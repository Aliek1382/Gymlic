<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
use Gymlic\TrainingWeek;
use Gymlic\Uuid;
use Gymlic\Validate;
use PDO;
use Throwable;

final class ClubClassController
{
    private static function authorize(string $club): PDO
    {
        $user = Auth::requireUser();
        Acl::require(Acl::managesClub($user['id'], $club), 'مدیریت کلاس در اختیار مالک و پذیرش باشگاه است.');
        $pdo = Database::connection();
        $check = $pdo->prepare("SELECT 1 FROM clubs WHERE id=? AND status='active'");
        $check->execute([$club]);
        Acl::require((bool)$check->fetchColumn(), 'باشگاه فعال نیست.');
        if (!Database::hasTable('club_class_sessions') || !Database::hasTable('club_class_participants')
            || !Database::hasColumn('class_attendance_logs', 'class_session_id')) {
            Response::error(503, 'migration_required', 'به‌روزرسانی دیتابیس کلاس‌های باشگاه لازم است.');
            exit;
        }
        return $pdo;
    }

    private static function roster(PDO $pdo, string $club): array
    {
        $stmt = $pdo->prepare("SELECT m.user_id AS id, p.first_name, p.last_name
            FROM memberships m JOIN profiles p ON p.id=m.user_id
            WHERE m.club_id=? AND m.role='athlete' AND m.status='active'
              AND (m.expires_at IS NULL OR DATE(m.expires_at)>=?)
            ORDER BY p.first_name,p.last_name,m.user_id");
        $stmt->execute([$club, TrainingWeek::today()]);
        return $stmt->fetchAll();
    }

    public static function today(array $params): void
    {
        $club = $params['id'];
        $pdo = self::authorize($club);
        $date = TrainingWeek::today();
        $stmt = $pdo->prepare("SELECT s.id,s.title,TIME_FORMAT(s.starts_at,'%H:%i') AS starts_at,
            p.id AS member_id,p.first_name,p.last_name,a.attended
            FROM club_class_sessions s
            LEFT JOIN club_class_participants c ON c.session_id=s.id
            LEFT JOIN profiles p ON p.id=c.member_id
            LEFT JOIN class_attendance_logs a ON a.class_session_id=s.id AND a.member_id=p.id
            WHERE s.club_id=? AND s.class_date=? AND s.cancelled_at IS NULL
            ORDER BY s.starts_at,s.id,p.first_name,p.last_name,p.id");
        $stmt->execute([$club,$date]);
        $groups = [];
        foreach ($stmt->fetchAll() as $row) {
            $id = $row['id'];
            $groups[$id] ??= ['id' => $id, 'title' => $row['title'], 'starts_at' => $row['starts_at'], 'members' => []];
            if ($row['member_id'] !== null) {
                $groups[$id]['members'][] = [
                    'id' => $row['member_id'], 'first_name' => $row['first_name'], 'last_name' => $row['last_name'],
                    'attended' => $row['attended'] === null ? null : (bool)$row['attended'],
                ];
            }
        }
        Response::ok(['date' => $date, 'items' => array_values($groups)]);
    }

    public static function members(array $params): void
    {
        Response::ok(['items' => self::roster(self::authorize($params['id']), $params['id'])]);
    }

    public static function create(array $params): void
    {
        $club = $params['id'];
        $pdo = self::authorize($club);
        $data = Validate::body();
        $title = is_string($data['title'] ?? null) ? trim($data['title']) : '';
        $time = $data['starts_at'] ?? null;
        $date = TrainingWeek::today();
        $members = $data['members'] ?? null;
        if ($title === '' || mb_strlen($title) > 100 || !is_string($time)
            || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)
            || ($data['date'] ?? null) !== $date
            || !is_array($members) || !array_is_list($members) || count($members) < 1 || count($members) > 100) {
            Response::error(422, 'invalid_class', 'نام، ساعت و بین ۱ تا ۱۰۰ عضو را برای کلاس امروز وارد کنید.');
            return;
        }
        $allowed = array_fill_keys(array_column(self::roster($pdo, $club), 'id'), true);
        $seen = [];
        foreach ($members as $id) {
            if (!is_string($id) || !isset($allowed[$id]) || isset($seen[$id])) {
                Response::error(422, 'invalid_class_roster', 'فهرست اعضای فعال را دوباره بررسی کنید.');
                return;
            }
            $seen[$id] = true;
        }

        $id = Uuid::v4();
        $pdo->beginTransaction();
        try {
            $pdo->prepare('INSERT INTO club_class_sessions (id,club_id,title,class_date,starts_at) VALUES (?,?,?,?,?)')
                ->execute([$id,$club,$title,$date,$time]);
            $stmt = $pdo->prepare('INSERT INTO club_class_participants (session_id,member_id) VALUES (?,?)');
            foreach ($members as $member) $stmt->execute([$id,$member]);
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        Response::ok(['id' => $id], 201);
    }

    private static function lockedSession(PDO $pdo, array $params): array|false
    {
        $stmt = $pdo->prepare('SELECT id,class_date FROM club_class_sessions WHERE id=? AND club_id=? AND cancelled_at IS NULL FOR UPDATE');
        $stmt->execute([$params['session'], $params['id']]);
        return $stmt->fetch();
    }

    public static function attendance(array $params): void
    {
        $pdo = self::authorize($params['id']);
        $data = Validate::body();
        if (!array_key_exists('attended', $data) || ($data['attended'] !== null && !is_bool($data['attended']))) {
            Response::error(422, 'invalid_attendance', 'وضعیت حضور معتبر نیست.');
            return;
        }
        $pdo->beginTransaction();
        try {
            $session = self::lockedSession($pdo, $params);
            $today = new \DateTimeImmutable(TrainingWeek::today());
            if (!$session || $session['class_date'] < $today->modify('-6 days')->format('Y-m-d')
                || $session['class_date'] > $today->format('Y-m-d') || ($data['date'] ?? null) !== $session['class_date']) {
                $pdo->rollBack();
                Response::error(422, 'class_unavailable', 'کلاس برای این تاریخ در دسترس نیست یا مهلت ثبت گذشته است.');
                return;
            }
            $member = $pdo->prepare('SELECT 1 FROM club_class_participants WHERE session_id=? AND member_id=?');
            $member->execute([$session['id'],$params['member']]);
            if (!$member->fetchColumn()) {
                $pdo->rollBack();
                Response::error(403, 'not_class_participant', 'این عضو در فهرست کلاس نیست.');
                return;
            }
            if ($data['attended'] === null) {
                $pdo->prepare('DELETE FROM class_attendance_logs WHERE class_session_id=? AND member_id=?')
                    ->execute([$session['id'],$params['member']]);
            } else {
                $pdo->prepare('INSERT INTO class_attendance_logs (id,club_id,member_id,attended,class_date,class_session_id)
                    VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE attended=VALUES(attended)')
                    ->execute([Uuid::v4(),$params['id'],$params['member'],(int)$data['attended'],$session['class_date'],$session['id']]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        Response::ok(['ok' => true]);
    }

    public static function cancel(array $params): void
    {
        $pdo = self::authorize($params['id']);
        $pdo->beginTransaction();
        try {
            $session = self::lockedSession($pdo, $params);
            $stmt = $pdo->prepare('SELECT 1 FROM class_attendance_logs WHERE class_session_id=? LIMIT 1');
            $stmt->execute([$params['session']]);
            if (!$session || $session['class_date'] !== TrainingWeek::today() || $stmt->fetchColumn()) {
                $pdo->rollBack();
                Response::error(409, 'class_in_use', 'فقط کلاس امروز که ثبت حضور ندارد، قابل لغو است.');
                return;
            }
            $pdo->prepare('UPDATE club_class_sessions SET cancelled_at=NOW() WHERE id=?')->execute([$session['id']]);
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        Response::ok(['ok' => true]);
    }
}
