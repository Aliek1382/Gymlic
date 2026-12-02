<?php
declare(strict_types=1);

namespace Gymlic;

use DateTimeImmutable;
use PDO;

final class WorkoutPeriod
{
    public static function ready(): bool
    {
        return Database::hasColumn('workout_assignments', 'schedule_mode')
            && Database::hasColumn('workout_assignments', 'starts_on')
            && Database::hasColumn('workout_assignments', 'release_mode');
    }

    public static function viewColumns(): string
    {
        return self::ready() ? ', schedule_mode, starts_on, release_mode' : '';
    }

    /** Qualifies an existing active-plan query; legacy plans keep their previous behavior. */
    public static function inEffectSql(string $alias = '', ?string $today = null): string
    {
        if (!self::ready()) {
            return '';
        }
        $col = $alias === '' ? '' : $alias . '.';
        $date = (new DateTimeImmutable($today ?? TrainingWeek::today()))->format('Y-m-d');
        return " AND ({$col}schedule_mode IS NULL OR ({$col}starts_on <= '{$date}'
            AND ({$col}schedule_mode = 'weekly' OR DATE_ADD({$col}starts_on, INTERVAL 28 DAY) > '{$date}')))";
    }

    public static function newestSql(string $alias = ''): string
    {
        $col = $alias === '' ? '' : $alias . '.';
        $start = self::ready() ? "COALESCE({$col}starts_on, DATE({$col}assigned_at)) DESC, " : '';
        return " ORDER BY {$start}{$col}assigned_at DESC, {$col}id DESC";
    }

    private static function start(array $plan): ?DateTimeImmutable
    {
        return isset($plan['schedule_mode'], $plan['starts_on'])
            ? new DateTimeImmutable($plan['starts_on']) : null;
    }

    /** Explicit training weeks run in seven-day blocks from the selected start date. */
    public static function weekStart(array $plan, string $today): string
    {
        $start = self::start($plan);
        if ($start === null) {
            return TrainingWeek::weekStart($today);
        }
        $offset = (int) $start->diff(new DateTimeImmutable($today))->format('%r%a');
        return $start->modify('+' . (7 * intdiv(max(0, $offset), 7)) . ' days')->format('Y-m-d');
    }

    public static function weekNumber(array $plan, string $today): int
    {
        $start = self::start($plan);
        if ($start === null) {
            return 0;
        }
        $offset = (int) $start->diff(new DateTimeImmutable($today))->format('%r%a');
        return $offset < 0 ? 0 : 1 + intdiv($offset, 7);
    }

    public static function sessionDate(array $plan, array $day): ?string
    {
        $start = self::start($plan);
        $weekday = array_search(TrainingWeek::headingWeekday($day['day_name'] ?? ''), TrainingWeek::WEEKDAYS, true);
        if ($start === null || $weekday === false) {
            return null;
        }
        $startIndex = ((int) $start->format('w') + 1) % 7;
        $offset = 7 * ((int) $day['week_number'] - 1) + ($weekday - $startIndex + 7) % 7;
        return $start->modify("+{$offset} days")->format('Y-m-d');
    }

    public static function released(array $plan, array $day, string $today): bool
    {
        $release = $plan['release_mode'] ?? 'all';
        if (($plan['schedule_mode'] ?? null) !== 'four_week' || $release === 'all') {
            return true;
        }
        if ($release === 'weekly') {
            return (int) $day['week_number'] <= self::weekNumber($plan, $today);
        }
        $date = self::sessionDate($plan, $day);
        return $date !== null && $date <= $today;
    }

    public static function validDate(mixed $value): bool
    {
        return is_string($value) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts) === 1
            && (int) $parts[1] >= 1000 && checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]);
    }

    /** Validate the content of a draft before any scheduled program is published. */
    public static function publicationError(PDO $pdo, string $id, array $schedule): ?string
    {
        $days = TrainingAdherence::loadDays($pdo, [$id])[$id] ?? [];
        $maxWeek = $schedule['schedule_mode'] === 'weekly' ? 1 : 4;
        $weeks = [];
        foreach ($days as $day) {
            $week = (int) $day['week_number'];
            if ($week < 1 || $week > $maxWeek) {
                return 'جلسه‌های خارج از بازهٔ این برنامه را جابه‌جا یا حذف کنید.';
            }
            if (!$day['has_exercises'] || TrainingWeek::headingWeekday($day['day_name'] ?? '') === null) {
                return 'برای هر جلسه یک روز هفته و حداقل یک حرکت مشخص کنید.';
            }
            $weeks[$week] = true;
        }
        $required = $schedule['release_mode'] === 'all' ? $maxWeek : 1;
        for ($week = 1; $week <= $required; $week++) {
            if (!isset($weeks[$week])) {
                return $required === 4
                    ? 'برای انتشار یکجای دوره، هر چهار هفته باید دست‌کم یک جلسه داشته باشند.'
                    : 'برای ثبت نهایی، حداقل یک جلسه در هفتهٔ اول بسازید.';
            }
        }
        return null;
    }
}
