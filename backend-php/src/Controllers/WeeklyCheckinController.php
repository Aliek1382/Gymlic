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
use Gymlic\TrainingWeek;
use Gymlic\Features;
use Gymlic\Settings;
use Gymlic\Validate;
use PDO;

final class WeeklyCheckinController
{
    private const TITLE = 'چک‌این هفتگی';

    private static function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('Asia/Tehran'));
    }

    private static function week(): string
    {
        return TrainingWeek::weekStart(self::now()->format('Y-m-d'));
    }

    private static function scheduleReady(): bool
    {
        return Database::hasColumn('weekly_checkin_settings', 'send_day')
            && Database::hasColumn('weekly_checkin_settings', 'send_time');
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
        $scheduleReady = self::scheduleReady();
        $schedule = $scheduleReady
            ? "COALESCE(s.send_day,0) AS send_day, COALESCE(TIME_FORMAT(s.send_time,'%H:%i'),'00:00') AS send_time"
            : "0 AS send_day, '00:00' AS send_time";
        $stmt = Database::connection()->prepare("SELECT r.id, COALESCE(NULLIF(TRIM(CONCAT_WS(' ',p.first_name,p.last_name)),''), p.email) AS name,
            COALESCE(s.enabled,0) AS enabled, s.notified_week, $schedule, a.week_start, a.effort, a.note
            FROM trainer_athletes r JOIN profiles p ON p.id = $peer
            LEFT JOIN weekly_checkin_settings s ON s.relation_id = r.id
            LEFT JOIN weekly_checkin_answers a ON a.relation_id = r.id
            WHERE $owner = ? AND r.status = 'active' ORDER BY name,r.id,a.week_start DESC");
        $stmt->execute([$user['id']]);
        $items = [];
        foreach ($stmt as $row) {
            if (!$trainer && !$row['enabled'] && !$row['week_start']) continue;
            $id = $row['id'];
            $items[$id] ??= ['id' => $id, 'name' => $row['name'], 'enabled' => (bool)$row['enabled'],
                'send_day' => (int)$row['send_day'], 'send_time' => $row['send_time'],
                'notified_this_week' => $row['notified_week'] === $week, 'answers' => []];
            if ($row['week_start']) {
                $items[$id]['answers'][] = ['week' => $row['week_start'], 'effort' => $row['effort'], 'note' => $row['note']];
            }
        }
        Response::ok(['available' => true, 'schedule_available' => $scheduleReady, 'week' => $week, 'items' => array_values($items)]);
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
        $data = Validate::body();
        $enabled = $data['enabled'] ?? null;
        if (!is_bool($enabled) || !self::ready()) {
            Response::error(400, 'unavailable', 'تغییر تنظیمات چک‌این ممکن نیست.');
            return;
        }
        if (array_key_exists('send_day', $data) || array_key_exists('send_time', $data)) {
            if (!self::scheduleReady()) {
                Response::error(503, 'migration_required', 'به‌روزرسانی زمان‌بندی چک‌این هنوز اجرا نشده است.');
                return;
            }
            $day = $data['send_day'] ?? null;
            $time = $data['send_time'] ?? null;
            if (!is_int($day) || $day < 0 || $day > 6 || !is_string($time)
                || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)) {
                Response::error(422, 'invalid_schedule', 'روز و ساعت معتبر انتخاب کنید.');
                return;
            }
            $pdo->prepare('INSERT INTO weekly_checkin_settings (relation_id,enabled,send_day,send_time) VALUES (?,?,?,?)
                ON DUPLICATE KEY UPDATE enabled=VALUES(enabled),send_day=VALUES(send_day),send_time=VALUES(send_time)')
                ->execute([$params['id'], (int)$enabled, $day, $time]);
        } else {
            $pdo->prepare('INSERT INTO weekly_checkin_settings (relation_id,enabled) VALUES (?,?)
                ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)')->execute([$params['id'], (int)$enabled]);
        }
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

    public static function notifyDue(PDO $pdo, ?DateTimeImmutable $now = null): void
    {
        if (!self::ready() || Settings::get('maintenance')['enabled'] || !Features::enabledFor('questionnaires', 'athlete')) {
            return;
        }
        $now = $now ? $now->setTimezone(new DateTimeZone('Asia/Tehran')) : self::now();
        $week = TrainingWeek::weekStart($now->format('Y-m-d'));
        $schedule = self::scheduleReady() ? ' AND (s.send_day < ? OR (s.send_day=? AND s.send_time <= ?))' : '';
        $weekday = ((int)$now->format('w') + 1) % 7;
        $timing = $schedule === '' ? [] : [$weekday, $weekday, $now->format('H:i:s')];
        $due = $pdo->prepare("SELECT r.id,r.trainer_id,r.athlete_id FROM weekly_checkin_settings s
            JOIN trainer_athletes r ON r.id=s.relation_id
            JOIN profiles p ON p.id=r.athlete_id AND p.is_suspended=0
            JOIN profiles t ON t.id=r.trainer_id AND t.is_suspended=0
            LEFT JOIN weekly_checkin_answers a ON a.relation_id=r.id AND a.week_start=?
            WHERE s.enabled=1 AND r.status='active' AND a.relation_id IS NULL
              AND (s.notified_week IS NULL OR s.notified_week < ?) $schedule ORDER BY r.id LIMIT 100");
        $due->execute([$week, $week, ...$timing]);
        $claim = $pdo->prepare("UPDATE weekly_checkin_settings s
            JOIN trainer_athletes r ON r.id=s.relation_id
            LEFT JOIN weekly_checkin_answers a ON a.relation_id=r.id AND a.week_start=?
            SET s.notified_week=? WHERE r.id=? AND r.status='active' AND s.enabled=1
            AND a.relation_id IS NULL AND (s.notified_week IS NULL OR s.notified_week < ?) $schedule");
        foreach ($due->fetchAll() as $row) {
            $pdo->beginTransaction();
            try {
                $claim->execute([$week, $week, $row['id'], $week, ...$timing]);
                if ($claim->rowCount()) {
                    Templates::notify($pdo, 'questionnaire_assigned', $row['athlete_id'], $row['trainer_id'],
                        'questionnaire_assigned', ['title' => self::TITLE], '/questionnaires');
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }
    }
}
