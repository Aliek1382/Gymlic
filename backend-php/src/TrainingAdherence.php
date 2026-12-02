<?php
declare(strict_types=1);

namespace Gymlic;

use DateTimeImmutable;
use PDO;

final class TrainingAdherence
{
    /** A single-week structured plan repeats. Numbered multi-week plans follow the assignment calendar. */
    public static function structuredDays(array $plan, array $days, string $today): array
    {
        if (isset($plan['schedule_mode'])) {
            $week = WorkoutPeriod::weekNumber($plan, $today);
            if ($week === 0 || ($plan['schedule_mode'] === 'four_week' && $week > 4)) {
                return [];
            }
            $week = $plan['schedule_mode'] === 'weekly' ? 1 : $week;
            return array_values(array_filter($days, static fn (array $day): bool => (int) $day['week_number'] === $week));
        }

        $week = TrainingWeek::weekStart($today);
        $base = TrainingWeek::weekStart(substr($plan['assigned_at'], 0, 10));
        $offset = (int)(new DateTimeImmutable($base))->diff(new DateTimeImmutable($week))->format('%r%a');
        if ($offset < 0) {
            return [];
        }
        $weekNumber = 1 + intdiv($offset, 7);
        $hasMultipleWeeks = (bool)array_filter($days, static fn (array $day): bool => (int)$day['week_number'] > 1);
        return $hasMultipleWeeks
            ? array_values(array_filter($days, static fn (array $day): bool => (int)$day['week_number'] === $weekNumber))
            : $days;
    }

    public static function sessions(array $plan, array $days, string $today): array
    {
        if (($plan['builder_mode'] ?? 'text') !== 'structured') {
            $headings = TrainingWeek::sessionHeadings($plan['description']);
            return array_map(static fn (string $heading): array =>
                ['key' => $heading, 'legacy' => $heading, 'released' => true], $headings);
        }
        $result = [];
        foreach (self::structuredDays($plan, $days, $today) as $day) {
            if (!$day['has_exercises']) {
                continue;
            }
            $digits = ['0'=>'۰','1'=>'۱','2'=>'۲','3'=>'۳','4'=>'۴','5'=>'۵','6'=>'۶','7'=>'۷','8'=>'۸','9'=>'۹'];
            $heading = trim($day['day_name'] ?? '') ?: strtr("هفته {$day['week_number']} — روز {$day['day_number']}", $digits);
            $result[] = ['key' => 'day:' . $day['id'], 'legacy' => $heading,
                'released' => WorkoutPeriod::released($plan, $day, $today)];
        }
        return $result;
    }

    /** Match a structured session's stable ID or its first matching legacy label. */
    public static function completedSessions(array $sessions, array $byKey): array
    {
        $legacyUsed = [];
        $done = [];
        foreach ($sessions as $session) {
            $key = $session['key'];
            $legacy = $session['legacy'];
            if (isset($byKey[$key])) {
                $done[$key] = $byKey[$key];
            } elseif (!isset($legacyUsed[$legacy]) && isset($byKey[$legacy])) {
                $done[$key] = $byKey[$legacy];
            }
            $legacyUsed[$legacy] = true;
        }
        return $done;
    }

    public static function loadDays(PDO $pdo, array $structuredIds): array
    {
        $days = [];
        if ($structuredIds !== [] && Database::hasTable('workout_plan_days') && Database::hasTable('workout_plan_exercises')) {
            $in = implode(',', array_fill(0, count($structuredIds), '?'));
            $stmt = $pdo->prepare("SELECT d.id,d.assignment_id,d.week_number,d.day_number,d.day_name,
                EXISTS (SELECT 1 FROM workout_plan_exercises e WHERE e.day_id=d.id) AS has_exercises
                FROM workout_plan_days d WHERE d.assignment_id IN ($in) ORDER BY d.sort_order,d.id");
            $stmt->execute($structuredIds);
            foreach ($stmt->fetchAll() as $row) {
                $days[$row['assignment_id']][] = $row;
            }
        }
        return $days;
    }

    public static function summary(PDO $pdo, array $plans, array $logs, ?string $today = null): array
    {
        $today ??= TrainingWeek::today();
        $structuredIds = array_column(array_filter($plans, static fn (array $plan): bool => ($plan['builder_mode'] ?? '') === 'structured'), 'id');
        $days = self::loadDays($pdo, $structuredIds);
        $starts = [];
        foreach ($plans as $plan) {
            $starts[$plan['id']] = WorkoutPeriod::weekStart($plan, $today);
        }
        $ticks = [];
        $dates = [];
        foreach ($logs as $log) {
            $date = $log['completed_on'];
            if ($date > $today) {
                continue;
            }
            $dates[$log['athlete_id']][] = $date;
            if (isset($starts[$log['assignment_id']]) && $date >= $starts[$log['assignment_id']]) {
                $ticks[$log['assignment_id']][$log['day_key']] = $log['id'] ?? true;
            }
        }

        $result = [];
        foreach ($plans as $plan) {
            $assignment = $plan['id'];
            $schedule = self::sessions($plan, $days[$assignment] ?? [], $today);
            $released = array_filter($schedule, static fn (array $session): bool => $session['released']);
            $done = self::completedSessions($released, $ticks[$assignment] ?? []);
            $count = count($schedule);
            $result[$plan['athlete_id']] = [
                'assignmentId' => $assignment, 'sessionsPerWeek' => $count, 'doneThisWeek' => count($done),
                'percent' => $count > 0 ? (int)round(100 * count($done) / $count) : null,
                'streakWeeks' => TrainingWeek::streak($dates[$plan['athlete_id']] ?? [], $today),
                'scheduledKeys' => array_column($released, 'key'), 'doneKeys' => (object)$done,
            ];
        }
        return $result;
    }

    public static function trainerPlans(PDO $pdo, string $trainerId): array
    {
        // A linked coach sees their own issued plans and ticks.
        $stmt = $pdo->prepare("SELECT a.* FROM workout_assignments a
            JOIN trainer_athletes ta ON ta.athlete_id=a.athlete_id AND ta.trainer_id=a.trainer_id AND ta.status='active'
            WHERE a.trainer_id=? AND a.status='active' AND a.is_template=0"
            . WorkoutPeriod::inEffectSql('a') . WorkoutPeriod::newestSql('a'));
        $stmt->execute([$trainerId]);
        $plans = [];
        foreach ($stmt->fetchAll() as $plan) {
            $plans[$plan['athlete_id']] ??= $plan;
        }
        return $plans;
    }

    public static function trainerLogs(PDO $pdo, string $trainerId, string $from): array
    {
        $stmt = $pdo->prepare("SELECT l.id,l.athlete_id,l.assignment_id,l.day_key,l.completed_on FROM workout_day_logs l
            JOIN workout_assignments a ON a.id=l.assignment_id
            JOIN trainer_athletes ta ON ta.athlete_id=l.athlete_id AND ta.trainer_id=a.trainer_id AND ta.status='active'
            WHERE a.trainer_id=? AND l.completed_on>=? AND l.completed_on<=?");
        $stmt->execute([$trainerId, $from, TrainingWeek::today()]);
        return $stmt->fetchAll();
    }
}
