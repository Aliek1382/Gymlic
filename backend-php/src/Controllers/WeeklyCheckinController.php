<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use DateTimeImmutable;
use DateTimeZone;
use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Limits;
use Gymlic\Response;
use Gymlic\Templates;
use Gymlic\Validate;
use PDO;

final class WeeklyCheckinController
{
    private const TITLE = 'چک‌این هفتگی';

    private static function week(): string
    {
        $today = new DateTimeImmutable('today', new DateTimeZone('Asia/Tehran'));
        $daysSinceSaturday = ((int) $today->format('w') + 1) % 7;
        return $today->modify("-$daysSinceSaturday days")->format('Y-m-d');
    }

    private static function ready(): bool
    {
        return Database::hasTable('weekly_checkin_settings') && Database::hasTable('weekly_checkin_answers');
    }

    public static function overview(): void
    {
        $user = Auth::requireUser();
        $trainer = $user['account_type'] === 'trainer';
        Acl::require($trainer || $user['account_type'] === 'athlete');
        $week = self::week();
        if (!self::ready()) {
            Response::ok(['week' => $week, 'available' => false, 'items' => []]);
            return;
        }
        $owner = $trainer ? 'r.trainer_id' : 'r.athlete_id';
        $peer = $trainer ? 'r.athlete_id' : 'r.trainer_id';
        $stmt = Database::connection()->prepare("SELECT r.id, COALESCE(NULLIF(TRIM(CONCAT_WS(' ',p.first_name,p.last_name)),''), p.email) AS name,
            COALESCE(s.enabled,0) AS enabled, a.week_start, a.effort, a.note
            FROM trainer_athletes r JOIN profiles p ON p.id = $peer
            LEFT JOIN weekly_checkin_settings s ON s.relation_id = r.id
            LEFT JOIN weekly_checkin_answers a ON a.relation_id = r.id
            WHERE $owner = ? AND r.status = 'active' ORDER BY name,r.id,a.week_start DESC");
        $stmt->execute([$user['id']]);
        $items = [];
        foreach ($stmt as $row) {
            if (!$trainer && !$row['enabled'] && !$row['week_start']) continue;
            $id = $row['id'];
            $items[$id] ??= ['id' => $id, 'name' => $row['name'], 'enabled' => (bool)$row['enabled'], 'answers' => []];
            if ($row['week_start']) {
                $items[$id]['answers'][] = ['week' => $row['week_start'], 'effort' => $row['effort'], 'note' => $row['note']];
            }
        }
        Response::ok(['available' => true, 'week' => $week, 'items' => array_values($items)]);
    }

    public static function configure(array $params): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT athlete_id FROM trainer_athletes WHERE id=? AND trainer_id=? AND status='active'");
        $stmt->execute([$params['id'], $user['id']]);
        $athlete = $stmt->fetchColumn();
        Acl::require($athlete !== false);
        Limits::requireWritable($user['id'], $athlete);
        $enabled = Validate::body()['enabled'] ?? null;
        if (!is_bool($enabled) || !self::ready()) {
            Response::error(400, 'unavailable', 'تغییر تنظیمات چک‌این ممکن نیست.');
            return;
        }
        $pdo->prepare('INSERT INTO weekly_checkin_settings (relation_id,enabled) VALUES (?,?)
            ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)')->execute([$params['id'], (int)$enabled]);
        Response::ok(['ok' => true]);
    }

    public static function answer(array $params): void
    {
        $user = Auth::requireUser();
        $data = Validate::body();
        $week = self::week();
        if (($data['week'] ?? null) !== $week) {
            Response::error(409, 'week_changed', 'هفته عوض شده است. صفحه را تازه کنید.');
            return;
        }
        $effort = $data['effort'] ?? null;
        $note = $data['note'] ?? '';
        if (!in_array($effort, ['light','balanced','hard'], true) || !is_string($note) || mb_strlen($note) > 1000) {
            Response::error(422, 'invalid_answer', 'فشار تمرین را انتخاب کنید و توضیح را حداکثر در ۱۰۰۰ نویسه بنویسید.');
            return;
        }
        if (!self::ready()) {
            Response::error(503, 'unavailable', 'چک‌این هنوز فعال نشده است.');
            return;
        }
        $pdo = Database::connection();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("SELECT r.trainer_id FROM trainer_athletes r JOIN weekly_checkin_settings s ON s.relation_id=r.id
                WHERE r.id=? AND r.athlete_id=? AND r.status='active' AND s.enabled=1 FOR UPDATE");
            $stmt->execute([$params['id'], $user['id']]);
            $trainer = $stmt->fetchColumn();
            if (!$trainer) {
                $pdo->rollBack();
                Response::error(403, 'forbidden', 'این چک‌این در دسترس شما نیست.');
                return;
            }
            $pdo->prepare('INSERT INTO weekly_checkin_answers (relation_id,week_start,effort,note) VALUES (?,?,?,?)')
                ->execute([$params['id'], $week, $effort, trim($note)]);
            Templates::notify($pdo,'questionnaire_submitted',$trainer,$user['id'],'questionnaire_submitted',['title'=>self::TITLE],'/questionnaires');
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof \PDOException && ($e->errorInfo[1] ?? null) === 1062) {
                Response::error(409, 'already_submitted', 'پاسخ این هفته قبلاً ثبت شده است.');
                return;
            }
            throw $e;
        }
        Response::ok(['ok'=>true]);
    }

    public static function notifyDue(PDO $pdo): void
    {
        if (!self::ready()) return;
        $week = self::week();
        $due = $pdo->prepare("SELECT r.id,r.trainer_id,r.athlete_id FROM weekly_checkin_settings s
            JOIN trainer_athletes r ON r.id=s.relation_id
            LEFT JOIN weekly_checkin_answers a ON a.relation_id=r.id AND a.week_start=?
            WHERE s.enabled=1 AND r.status='active' AND a.relation_id IS NULL
              AND (s.notified_week IS NULL OR s.notified_week < ?) LIMIT 100");
        $due->execute([$week,$week]);
        foreach ($due->fetchAll() as $row) {
            $pdo->beginTransaction();
            try {
                $claim = $pdo->prepare("UPDATE weekly_checkin_settings s
                    JOIN trainer_athletes r ON r.id=s.relation_id
                    LEFT JOIN weekly_checkin_answers a ON a.relation_id=r.id AND a.week_start=?
                    SET s.notified_week=? WHERE r.id=? AND r.status='active' AND s.enabled=1
                    AND a.relation_id IS NULL AND (s.notified_week IS NULL OR s.notified_week < ?)");
                $claim->execute([$week, $week, $row['id'], $week]);
                if ($claim->rowCount()) {
                    Templates::notify($pdo,'questionnaire_assigned',$row['athlete_id'],$row['trainer_id'],'questionnaire_assigned',['title'=>self::TITLE],'/questionnaires');
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }
    }
}
