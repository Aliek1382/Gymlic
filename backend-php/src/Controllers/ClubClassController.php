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

    private static function roster(PDO $pdo, string $club, string $date): array
    {
        $stmt = $pdo->prepare("SELECT m.user_id AS id, p.first_name, p.last_name
            FROM memberships m JOIN profiles p ON p.id=m.user_id
            WHERE m.club_id=? AND m.role='athlete' AND m.status='active'
              AND (m.expires_at IS NULL OR DATE(m.expires_at)>=?)
            ORDER BY p.first_name,p.last_name,m.user_id");
        $stmt->execute([$club, $date]);
        return $stmt->fetchAll();
    }

    public static function today(array $params): void
    {
        $club = $params['id'];
        $pdo = self::authorize($club);
        $date = self::day($_GET['date'] ?? TrainingWeek::today(), -30, 60);
        $booking = Database::hasTable('club_class_booking_options');
        $capacity = $booking ? 'b.capacity' : 'NULL';
        $bookingJoin = $booking ? 'LEFT JOIN club_class_booking_options b ON b.session_id=s.id' : '';
        $stmt = $pdo->prepare("SELECT s.id,s.title,TIME_FORMAT(s.starts_at,'%H:%i') AS starts_at,
            {$capacity} AS capacity, p.id AS member_id,p.first_name,p.last_name,a.attended
            FROM club_class_sessions s {$bookingJoin}
            LEFT JOIN club_class_participants c ON c.session_id=s.id
            LEFT JOIN profiles p ON p.id=c.member_id
            LEFT JOIN class_attendance_logs a ON a.class_session_id=s.id AND a.member_id=p.id
            WHERE s.club_id=? AND s.class_date=? AND s.cancelled_at IS NULL
            ORDER BY s.starts_at,s.id,p.first_name,p.last_name,p.id");
        $stmt->execute([$club,$date]);
        $groups = [];
        foreach ($stmt->fetchAll() as $row) {
            $id = $row['id'];
            $groups[$id] ??= ['id' => $id, 'title' => $row['title'], 'starts_at' => $row['starts_at'], 'capacity' => $row['capacity'] === null ? null : (int)$row['capacity'], 'members' => []];
            if ($row['member_id'] !== null) {
                $groups[$id]['members'][] = [
                    'id' => $row['member_id'], 'first_name' => $row['first_name'], 'last_name' => $row['last_name'],
                    'attended' => $row['attended'] === null ? null : (bool)$row['attended'],
                ];
            }
        }
        Response::ok(['date' => $date, 'booking_ready' => $booking, 'items' => array_values($groups)]);
    }

    public static function members(array $params): void
    {
        Response::ok(['items' => self::roster(self::authorize($params['id']), $params['id'], self::day($_GET['date'] ?? TrainingWeek::today(), 0, 60))]);
    }

    public static function create(array $params): void
    {
        $club = $params['id'];
        $pdo = self::authorize($club);
        $data = Validate::body();
        $title = is_string($data['title'] ?? null) ? trim($data['title']) : '';
        $time = $data['starts_at'] ?? null;
        $date = self::day($data['date'] ?? null, 0, 60);
        $members = $data['members'] ?? null;
        $capacity = $data['capacity'] ?? null;
        if ($title === '' || mb_strlen($title) > 100 || !is_string($time)
            || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)
            || !is_array($members) || !array_is_list($members) || count($members) > 100
            || ($capacity === null && $members === [])
            || ($capacity !== null && (!is_int($capacity) || $capacity < max(1, count($members)) || $capacity > 100))) {
            Response::error(422, 'invalid_class', 'نام، ساعت و فهرست اعضا یا ظرفیت رزرو را بررسی کنید. ظرفیت باید بین ۱ تا ۱۰۰ نفر باشد.');
            return;
        }
        if ($capacity !== null) {
            self::requireBooking();
            if (self::hasStarted($date, $time)) {
                Response::error(422, 'class_started', 'برای رزرو، ساعت شروع باید در آینده باشد.');
                return;
            }
        }
        $allowed = array_fill_keys(array_column(self::roster($pdo, $club, $date), 'id'), true);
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
            if ($capacity !== null) {
                $pdo->prepare('INSERT INTO club_class_booking_options (session_id,capacity) VALUES (?,?)')
                    ->execute([$id, $capacity]);
            }
            $stmt = $pdo->prepare('INSERT INTO club_class_participants (session_id,member_id) VALUES (?,?)');
            foreach ($members as $member) $stmt->execute([$id,$member]);
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        Response::ok(['id' => $id], 201);
    }

    private static function day(mixed $date, int $from, int $to): string
    {
        $today = new \DateTimeImmutable(TrainingWeek::today());
        if (!is_string($date) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
            || !checkdate((int)substr($date, 5, 2), (int)substr($date, 8, 2), (int)substr($date, 0, 4))
            || $date < $today->modify("{$from} days")->format('Y-m-d')
            || $date > $today->modify("{$to} days")->format('Y-m-d')) {
            Response::error(422, 'invalid_class_date', 'تاریخ در بازهٔ قابل انتخاب کلاس‌ها نیست.');
            exit;
        }
        return $date;
    }

    private static function requireBooking(): void
    {
        if (!Database::hasTable('club_class_booking_options')) {
            Response::error(503, 'migration_required', 'به‌روزرسانی دیتابیس رزرو کلاس لازم است.');
            exit;
        }
    }

    private static function hasStarted(string $date, string $time): bool
    {
        $now = new \DateTimeImmutable('now', new \DateTimeZone('Asia/Tehran'));
        return "{$date} " . substr($time, 0, 5) <= $now->format('Y-m-d H:i');
    }

    private static function athleteMembership(PDO $pdo, string $club, string $user): array
    {
        $stmt = $pdo->prepare("SELECT m.expires_at FROM memberships m JOIN clubs c ON c.id=m.club_id
            WHERE m.club_id=? AND m.user_id=? AND m.role='athlete' AND m.status='active' AND c.status='active'");
        $stmt->execute([$club, $user]);
        $membership = $stmt->fetch();
        Acl::require((bool)$membership, 'رزرو کلاس برای اعضای فعال همین باشگاه است.');
        return $membership;
    }

    public static function available(array $params): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $membership = self::athleteMembership($pdo, $params['id'], $user['id']);
        self::requireBooking();
        $window = (new \DateTimeImmutable(TrainingWeek::today()))->modify('+60 days')->format('Y-m-d');
        $stmt = $pdo->prepare("SELECT s.id,s.title,s.class_date,TIME_FORMAT(s.starts_at,'%H:%i') AS starts_at,
            b.capacity,COUNT(p.member_id) AS booked,
            MAX(CASE WHEN p.member_id=? THEN 1 ELSE 0 END) AS reserved,
            s.cancelled_at IS NOT NULL AS cancelled
            FROM club_class_booking_options b JOIN club_class_sessions s ON s.id=b.session_id
            LEFT JOIN club_class_participants p ON p.session_id=s.id
            WHERE s.club_id=? AND s.class_date BETWEEN ? AND ?
            GROUP BY s.id,s.title,s.class_date,s.starts_at,b.capacity,s.cancelled_at
            HAVING cancelled=0 OR reserved=1
            ORDER BY s.class_date,s.starts_at,s.id");
        $stmt->execute([$user['id'], $params['id'], TrainingWeek::today(), $window]);
        $items = [];
        foreach ($stmt as $row) {
            $row['reserved'] = (bool)$row['reserved'];
            $row['cancelled'] = (bool)$row['cancelled'];
            $row['started'] = self::hasStarted($row['class_date'], $row['starts_at']);
            if ($row['started'] && !$row['reserved']) continue;
            $row['capacity'] = (int)$row['capacity'];
            $row['booked'] = (int)$row['booked'];
            $row['eligible'] = $membership['expires_at'] === null || $membership['expires_at'] >= $row['class_date'];
            $items[] = $row;
        }
        Response::ok(['items' => $items]);
    }

    public static function reserve(array $params, bool $reserve): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        self::requireBooking();
        $pdo->beginTransaction();
        try {
            $membership = self::athleteMembership($pdo, $params['id'], $user['id']);
            $session = self::lockedSession($pdo, $params);
            if (!$session || self::hasStarted($session['class_date'], $session['starts_at'])) {
                $pdo->rollBack();
                Response::error(409, 'booking_closed', 'مهلت رزرو یا لغو این کلاس تمام شده است.');
                return;
            }
            if ($reserve && $membership['expires_at'] !== null && $membership['expires_at'] < $session['class_date']) {
                $pdo->rollBack();
                Response::error(422, 'membership_expired', 'عضویت شما در تاریخ کلاس معتبر نیست.');
                return;
            }
            $stmt = $pdo->prepare('SELECT capacity FROM club_class_booking_options WHERE session_id=?');
            $stmt->execute([$session['id']]);
            $capacity = $stmt->fetchColumn();
            if ($capacity === false) {
                $pdo->rollBack();
                Response::error(409, 'booking_closed', 'رزرو آنلاین برای این کلاس فعال نیست.');
                return;
            }
            $stmt = $pdo->prepare('SELECT member_id FROM club_class_participants WHERE session_id=? FOR UPDATE');
            $stmt->execute([$session['id']]);
            $participants = $stmt->fetchAll(PDO::FETCH_COLUMN);
            $already = in_array($user['id'], $participants, true);
            if ($reserve && !$already && count($participants) >= (int)$capacity) {
                $pdo->rollBack();
                Response::error(409, 'class_full', 'ظرفیت کلاس تکمیل شده است.');
                return;
            }
            if (!$reserve && $already) {
                $pdo->prepare('DELETE FROM club_class_participants WHERE session_id=? AND member_id=?')
                    ->execute([$session['id'], $user['id']]);
            } elseif ($reserve && !$already) {
                $pdo->prepare('INSERT INTO club_class_participants (session_id,member_id) VALUES (?,?)')
                    ->execute([$session['id'], $user['id']]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
        Response::ok(['reserved' => $reserve]);
    }

    private static function lockedSession(PDO $pdo, array $params): array|false
    {
        $stmt = $pdo->prepare('SELECT id,class_date,starts_at FROM club_class_sessions WHERE id=? AND club_id=? AND cancelled_at IS NULL FOR UPDATE');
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
            if (Database::hasTable('club_class_booking_options')) {
                $booking = $pdo->prepare('SELECT 1 FROM club_class_booking_options WHERE session_id=?');
                $booking->execute([$session['id']]);
                if ($booking->fetchColumn() && !self::hasStarted($session['class_date'], $session['starts_at'])) {
                    $pdo->rollBack();
                    Response::error(409, 'class_not_started', 'ثبت حضور از زمان شروع کلاس در دسترس است.');
                    return;
                }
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
            if (!$session || $session['class_date'] < TrainingWeek::today() || $stmt->fetchColumn()) {
                $pdo->rollBack();
                Response::error(409, 'class_in_use', 'فقط کلاس امروز یا آینده که ثبت حضور ندارد، قابل لغو است.');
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
