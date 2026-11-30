<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use DateTimeImmutable;
use DateTimeZone;
use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
use Gymlic\Settings;
use Gymlic\Templates;
use Gymlic\TrainingWeek;
use Gymlic\Validate;
use PDO;

final class WorkoutReminderController
{
    // Match the workout page's most recently assigned active plan.
    private const ACTIVE_PLAN = "SELECT w.id FROM workout_assignments w WHERE w.athlete_id = %s
        AND w.status='active' AND w.is_template=0 ORDER BY w.assigned_at DESC, w.id DESC LIMIT 1";

    private static function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('Asia/Tehran'));
    }

    private static function athlete(): string
    {
        $user = Auth::requireUser();
        Acl::require($user['account_type'] === 'athlete');
        return $user['id'];
    }

    private static function schedule(PDO $pdo, array $plan, string $today): array
    {
        if (($plan['builder_mode'] ?? 'text') === 'structured') {
            $stmt = $pdo->prepare('SELECT d.week_number,d.day_name FROM workout_plan_days d WHERE d.assignment_id=?
                AND EXISTS (SELECT 1 FROM workout_plan_exercises e WHERE e.day_id=d.id)');
            $stmt->execute([$plan['id']]);
            $rows = $stmt->fetchAll();
            $weeks = array_unique(array_column($rows, 'week_number'));
            $restrictWeek = count($weeks) > 1 || (bool) array_filter($weeks, static fn ($number) => (int)$number > 1);
            $assigned = new DateTimeImmutable(TrainingWeek::weekStart(substr($plan['assigned_at'], 0, 10)));
            $current = new DateTimeImmutable(TrainingWeek::weekStart($today));
            $weekNumber = 1 + (int) floor((int)$assigned->diff($current)->format('%r%a') / 7);
            $currentRows = $restrictWeek
                ? array_filter($rows, static fn (array $row): bool => (int)$row['week_number'] === $weekNumber)
                : $rows;
            $days = self::namedDays(array_column($currentRows, 'day_name'));
            return [
                'automatic' => $days !== [] || ($restrictWeek && $currentRows === []),
                'days' => $days,
            ];
        }

        preg_match_all('/^([^\n]+):[^\S\n]*$/m', $plan['description'] ?? '', $headings);
        $days = self::namedDays($headings[1]);
        return ['automatic' => $days !== [], 'days' => $days];
    }

    private static function namedDays(array $headings): array
    {
        $names = array_map(static fn ($heading) => TrainingWeek::headingWeekday((string)$heading), $headings);
        return array_values(array_intersect(TrainingWeek::WEEKDAYS, $names));
    }

    public static function get(): void
    {
        $id = self::athlete();
        if (!Database::hasTable('workout_reminders')) {
            Response::ok(['available' => false]);
            return;
        }
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM workout_assignments WHERE id=(' . sprintf(self::ACTIVE_PLAN, '?') . ')');
        $stmt->execute([$id]);
        $plan = $stmt->fetch();
        if (!$plan || InvoiceController::isLocked('workout_plan', $plan['id'])) {
            Response::ok(['available' => false]);
            return;
        }

        $stmt = $pdo->prepare('SELECT remind_at,manual_days FROM workout_reminders WHERE athlete_id=?');
        $stmt->execute([$id]);
        $settings = $stmt->fetch();
        $schedule = self::schedule($pdo, $plan, self::now()->format('Y-m-d'));
        Response::ok(['available' => true, 'time' => isset($settings['remind_at']) ? substr($settings['remind_at'], 0, 5) : null,
            'manual_days' => $settings ? json_decode($settings['manual_days'], true) : [],
            'automatic' => $schedule['automatic'], 'days' => $schedule['days']]);
    }

    public static function save(): void
    {
        $id = self::athlete();
        if (!Database::hasTable('workout_reminders')) {
            Response::error(503, 'migration_required', 'یادآور تمرین هنوز فعال نشده است.');
            return;
        }
        $data = Validate::body();
        $time = $data['time'] ?? null;
        $days = $data['manual_days'] ?? [];
        if (!array_key_exists('time', $data)
            || ($time !== null && (!is_string($time) || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)))
            || !is_array($days) || !array_is_list($days) || count($days) > 7) {
            Response::error(422, 'invalid_reminder', 'ساعت یا روزهای یادآوری معتبر نیست.');
            return;
        }
        foreach ($days as $day) {
            if (!in_array($day, TrainingWeek::WEEKDAYS, true)) {
                Response::error(422, 'invalid_day', 'روز یادآوری معتبر نیست.');
                return;
            }
        }
        Database::connection()->prepare('INSERT INTO workout_reminders (athlete_id,remind_at,manual_days) VALUES (?,?,?)
            ON DUPLICATE KEY UPDATE remind_at=VALUES(remind_at), manual_days=VALUES(manual_days)')
            ->execute([$id, $time, json_encode(array_values(array_unique($days)), JSON_UNESCAPED_UNICODE)]);
        Response::ok(['ok' => true]);
    }

    public static function notifyDue(PDO $pdo): void
    {
        if (!Database::hasTable('workout_reminders') || Settings::get('maintenance')['enabled']) {
            return;
        }
        $now = self::now();
        $date = $now->format('Y-m-d');
        $time = $now->format('H:i:s');
        // Catch delayed cron runs within the hour without sending stale alerts.
        $earliest = $now->modify('-59 minutes');
        $start = $earliest->format('Y-m-d') === $date ? $earliest->format('H:i:s') : '00:00:00';
        $weekday = TrainingWeek::WEEKDAYS[((int)$now->format('w') + 1) % 7];
        $active = sprintf(self::ACTIVE_PLAN, 'r.athlete_id');
        $due = $pdo->prepare("SELECT w.*,r.remind_at,r.manual_days FROM workout_reminders r
            JOIN profiles p ON p.id=r.athlete_id
            JOIN workout_assignments w ON w.id=($active)
            WHERE p.is_suspended=0 AND p.account_type='athlete' AND r.remind_at BETWEEN ? AND ?
              AND (r.last_sent_on IS NULL OR r.last_sent_on < ?)");
        $due->execute([$start, $time, $date]);
        $claim = $pdo->prepare("UPDATE workout_reminders r SET last_sent_on=? WHERE r.athlete_id=?
            AND r.remind_at=? AND r.manual_days=? AND (r.last_sent_on IS NULL OR r.last_sent_on < ?)
            AND ?=($active) AND NOT EXISTS (SELECT 1 FROM workout_day_logs l
              WHERE l.athlete_id=r.athlete_id AND l.assignment_id=? AND l.completed_on=?)");
        foreach ($due->fetchAll() as $plan) {
            $schedule = self::schedule($pdo, $plan, $date);
            $days = $schedule['automatic'] ? $schedule['days'] : json_decode($plan['manual_days'], true);
            if (!in_array($weekday, $days, true) || InvoiceController::isLocked('workout_plan', $plan['id'])) {
                continue;
            }

            $pdo->beginTransaction();
            try {
                $claim->execute([$date, $plan['athlete_id'], $plan['remind_at'], $plan['manual_days'], $date,
                    $plan['id'], $plan['id'], $date]);
                if ($claim->rowCount()) {
                    Templates::notify($pdo, 'workout_reminder', $plan['athlete_id'], null,
                        'workout_reminder', ['title' => $plan['title']], '/workout');
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }
    }
}
