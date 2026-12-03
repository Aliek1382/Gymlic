<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use DateTimeImmutable;
use DateTimeZone;
use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Features;
use Gymlic\Response;
use Gymlic\Settings;
use Gymlic\Templates;
use Gymlic\Tiers;
use Gymlic\Validate;
use PDO;

final class NutritionTrackingController
{
    private static function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('Asia/Tehran'));
    }

    private static function ready(): bool
    {
        return Database::hasTable('nutrition_meal_logs') && Database::hasTable('nutrition_meal_reminders');
    }

    // Text plans use the same colon-terminated headings as the plan viewer.
    // The occurrence count distinguishes repeated meal names.
    public static function meals(PDO $pdo, array $plan): array
    {
        $stmt = $pdo->prepare('SELECT m.id AS meal_key, m.meal_name,
            EXISTS (SELECT 1 FROM nutrition_plan_items i WHERE i.meal_id=m.id) AS has_items
            FROM nutrition_plan_meals m WHERE m.assignment_id=? ORDER BY m.sort_order, m.id');
        $stmt->execute([$plan['id']]);
        $structured = $stmt->fetchAll();
        if ($structured !== []) {
            return array_values(array_filter($structured, static fn (array $meal): bool => (bool) $meal['has_items']));
        }

        $meals = [];
        $counts = [];
        $heading = null;
        foreach (explode("\n", $plan['description'] ?? '') as $line) {
            $line = trim($line);
            if (strlen($line) > 1 && str_ends_with($line, ':')) {
                $heading = trim(substr($line, 0, -1));
            } elseif ($line !== '' && $heading !== null) {
                $index = $counts[$heading] ?? 0;
                $counts[$heading] = $index + 1;
                $meals[] = ['meal_key' => hash('sha256', $heading . ':' . $index), 'meal_name' => $heading];
                $heading = null;
            }
        }
        return $meals;
    }

    private static function ownedPlan(string $id): array
    {
        $user = Auth::requireUser();
        $stmt = Database::connection()->prepare("SELECT n.* FROM nutrition_assignments n WHERE n.id=? AND n.athlete_id=?
            AND n.status='active' AND n.is_template=0");
        $stmt->execute([$id, $user['id']]);
        $plan = $stmt->fetch();
        Acl::require($plan && !InvoiceController::isLocked('nutrition_plan', $id));
        return $plan;
    }

    public static function athlete(array $params): void
    {
        self::overview(self::ownedPlan($params['id']), true);
    }

    public static function trainer(array $params): void
    {
        $user = Auth::requireUser();
        $own = $user['id'] === $params['id'];
        Acl::require($own ? $user['account_type'] === 'athlete' : Acl::isTrainerOf($user['id'], $params['id']));
        if (!self::ready()) {
            Response::ok(['available' => false]);
            return;
        }

        $pdo = Database::connection();
        $scope = $own ? '' : ' AND trainer_id=?';
        $stmt = $pdo->prepare("SELECT n.*, (SELECT MAX(l.logged_on) FROM nutrition_meal_logs l WHERE l.assignment_id=n.id) AS last_logged_on
            FROM nutrition_assignments n WHERE athlete_id=? $scope
            AND status IN ('active','completed','cancelled') AND is_template=0 ORDER BY assigned_at DESC,id DESC");
        $stmt->execute($own ? [$params['id']] : [$params['id'], $user['id']]);
        $rows = $stmt->fetchAll();
        $options = [];
        foreach ($rows as $index => $row) {
            $next = $rows[$index - 1] ?? null;
            $end = self::periodEnd($row, $next);
            if ($own && $row['status'] === 'active' && $next === null) {
                continue; // Today's logging is already in the active plan.
            }
            if ($own && InvoiceController::isLocked('nutrition_plan', $row['id'])) {
                continue;
            }
            $row['period_end'] = $end;
            $options[$row['id']] = $row;
        }
        $selected = $_GET['plan_id'] ?? array_key_first($options);
        if (!is_string($selected) || !isset($options[$selected])) {
            Response::ok(['available' => false, 'plans' => []]);
            return;
        }
        $choices = array_map(static fn (array $row): array => [
            'id' => $row['id'], 'title' => $row['title'],
            'started' => substr($row['assigned_at'], 0, 10), 'ended' => $row['period_end'],
        ], array_values($options));
        self::overview($options[$selected], false, $choices);
    }

    private static function periodEnd(array $row, ?array $next): ?string
    {
        $end = $row['status'] === 'active' ? null : substr($row['updated_at'], 0, 10);
        if ($next !== null) {
            $switchDate = substr($next['assigned_at'], 0, 10);
            $lastDay = (new DateTimeImmutable($switchDate))->modify('-1 day')->format('Y-m-d');
            $end = min($end ?? $lastDay, $lastDay);
        }
        if ($end === null) {
            return null;
        }
        // Preserve actual entries on the switch day and any records made by older clients.
        return max($end, substr($row['assigned_at'], 0, 10), $row['last_logged_on'] ?? '');
    }

    private static function dates(array $plan, DateTimeImmutable $day, int $weeksAgo = 0): array
    {
        $startOfWeek = \Gymlic\TrainingWeek::weekStart($day->format('Y-m-d'));
        $start = new DateTimeImmutable(\Gymlic\TrainingWeek::shift($startOfWeek, -$weeksAgo));
        $lastDay = $weeksAgo === 0 ? $day->format('Y-m-d') : $start->modify('+6 days')->format('Y-m-d');
        $dates = [];
        for ($i = 0; $i <= 6; $i++) {
            $date = $start->modify("+$i days")->format('Y-m-d');
            if ($date >= substr($plan['assigned_at'], 0, 10) && $date <= $lastDay) {
                $dates[] = $date;
            }
        }
        return $dates;
    }

    private static function overview(?array $plan, bool $own, array $plans = []): void
    {
        if (!$plan || !self::ready()) {
            Response::ok(['available' => false]);
            return;
        }

        $pdo = Database::connection();
        $today = self::now()->format('Y-m-d');
        $anchor = new DateTimeImmutable(min($plan['period_end'] ?? $today, $today));
        $weeksAgo = filter_var($_GET['weeks_ago'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 520]]);
        if ($weeksAgo === false) {
            Response::error(422, 'invalid_week', 'هفتهٔ انتخاب‌شده معتبر نیست.');
            return;
        }
        $dates = self::dates($plan, $anchor, $weeksAgo);
        $name = Database::hasColumn('nutrition_meal_logs', 'meal_name') ? 'meal_name' : 'NULL AS meal_name';
        $stmt = $pdo->prepare("SELECT meal_key,logged_on,result,note,$name FROM nutrition_meal_logs
            WHERE assignment_id=? AND logged_on BETWEEN ? AND ? ORDER BY logged_on,meal_key");
        $logs = [];
        if ($dates !== []) {
            $stmt->execute([$plan['id'], $dates[0], $dates[count($dates) - 1]]);
            $logs = $stmt->fetchAll();
        }
        $reminders = [];
        if ($own) {
            $stmt = $pdo->prepare('SELECT meal_key, TIME_FORMAT(remind_at,"%H:%i") FROM nutrition_meal_reminders WHERE assignment_id=?');
            $stmt->execute([$plan['id']]);
            $reminders = (object) $stmt->fetchAll(PDO::FETCH_KEY_PAIR);
        }
        Response::ok(['available' => true, 'title' => $plan['title'], 'plan_id' => $plan['id'], 'plans' => $plans,
            'historical' => isset($plan['period_end']), 'dates' => $dates, 'today' => $today,
            'has_previous' => $weeksAgo < 520 && self::dates($plan, $anchor, $weeksAgo + 1) !== [],
            'meals' => self::meals($pdo, $plan), 'logs' => $logs, 'reminders' => $reminders]);
    }

    private static function ownsMeal(array $params): array
    {
        $plan = self::ownedPlan($params['id']);
        if (!self::ready()) {
            Response::error(503, 'migration_required', 'ثبت وعده هنوز فعال نشده است.');
            exit;
        }
        $meals = array_column(self::meals(Database::connection(), $plan), 'meal_name', 'meal_key');
        Acl::require(isset($meals[$params['meal']]));
        return $plan + ['tracked_meal_name' => $meals[$params['meal']]];
    }

    public static function log(array $params): void
    {
        $plan = self::ownsMeal($params);
        $data = Validate::body();
        $date = $data['date'] ?? null;
        $result = $data['result'] ?? null;
        $note = $data['note'] ?? '';
        $now = self::now();
        // Cover a week boundary during offline replay, while keeping dates
        // before assignment and future dates outside the write window.
        $oldest = max(substr($plan['assigned_at'], 0, 10), $now->modify('-6 days')->format('Y-m-d'));
        if (!is_string($date) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
            || !checkdate((int) substr($date, 5, 2), (int) substr($date, 8, 2), (int) substr($date, 0, 4))
            || $date < $oldest || $date > $now->format('Y-m-d')) {
            Response::error(422, 'meal_log_date_unavailable', 'مهلت ثبت این وعده گذشته است یا تاریخ آن در بازهٔ برنامه نیست.');
            return;
        }
        if (!array_key_exists('result', $data) || !in_array($result, ['followed', 'changed', 'skipped', null], true)
            || !is_string($note) || mb_strlen($note) > 500) {
            Response::error(422, 'invalid_meal_log', 'تاریخ، نتیجه یا یادداشت وعده معتبر نیست.');
            return;
        }

        $pdo = Database::connection();
        $key = [$params['id'], $params['meal'], $date];
        if ($result === null) {
            $pdo->prepare('DELETE FROM nutrition_meal_logs WHERE assignment_id=? AND meal_key=? AND logged_on=?')->execute($key);
        } elseif (Database::hasColumn('nutrition_meal_logs', 'meal_name')) {
            $pdo->prepare('INSERT INTO nutrition_meal_logs (assignment_id,meal_key,logged_on,result,note,meal_name) VALUES (?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE result=VALUES(result), note=VALUES(note), meal_name=VALUES(meal_name)')
                ->execute([...$key, $result, $result === 'changed' ? trim($note) : '', mb_substr($plan['tracked_meal_name'], 0, 255)]);
        } else {
            $pdo->prepare('INSERT INTO nutrition_meal_logs (assignment_id,meal_key,logged_on,result,note) VALUES (?,?,?,?,?)
                ON DUPLICATE KEY UPDATE result=VALUES(result), note=VALUES(note)')
                ->execute([...$key, $result, $result === 'changed' ? trim($note) : '']);
        }
        Response::ok(['ok' => true]);
    }

    public static function reminder(array $params): void
    {
        self::ownsMeal($params);
        $time = Validate::body()['time'] ?? null;
        if ($time !== null && (!is_string($time) || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time))) {
            Response::error(422, 'invalid_time', 'ساعت یادآوری معتبر نیست.');
            return;
        }
        Database::connection()->prepare('INSERT INTO nutrition_meal_reminders (assignment_id,meal_key,remind_at) VALUES (?,?,?)
            ON DUPLICATE KEY UPDATE remind_at=VALUES(remind_at)')->execute([$params['id'], $params['meal'], $time]);
        Response::ok(['ok' => true]);
    }

    public static function notifyDue(PDO $pdo): void
    {
        if (!self::ready() || Settings::get('maintenance')['enabled'] || !Features::enabledFor('nutrition', 'athlete')) {
            return;
        }
        $now = self::now();
        $date = $now->format('Y-m-d');
        $time = $now->format('H:i:s');
        $stmt = $pdo->prepare("SELECT n.*, r.meal_key FROM nutrition_meal_reminders r
            JOIN nutrition_assignments n ON n.id=r.assignment_id JOIN profiles p ON p.id=n.athlete_id
            WHERE n.status='active' AND n.is_template=0 AND p.is_suspended=0
            AND NOT EXISTS (SELECT 1 FROM nutrition_assignments newer WHERE newer.athlete_id=n.athlete_id
                AND newer.status='active' AND newer.is_template=0 AND newer.assigned_at>n.assigned_at)
            AND r.remind_at<=? AND (r.last_sent_on IS NULL OR r.last_sent_on<?)
            AND NOT EXISTS (SELECT 1 FROM nutrition_meal_logs l WHERE l.assignment_id=n.id AND l.meal_key=r.meal_key AND l.logged_on=?)");
        $stmt->execute([$time, $date, $date]);
        $claim = $pdo->prepare('UPDATE nutrition_meal_reminders r SET last_sent_on=?
            WHERE r.assignment_id=? AND r.meal_key=? AND r.remind_at<=? AND (r.last_sent_on IS NULL OR r.last_sent_on<?)
            AND NOT EXISTS (SELECT 1 FROM nutrition_meal_logs l WHERE l.assignment_id=r.assignment_id AND l.meal_key=r.meal_key AND l.logged_on=?)');
        foreach ($stmt->fetchAll() as $plan) {
            if (InvoiceController::isLocked('nutrition_plan', $plan['id']) ||
                !Tiers::allowsUser($pdo, ['id' => $plan['athlete_id'], 'account_type' => 'athlete'], 'nutrition')) {
                continue;
            }
            $meals = array_column(self::meals($pdo, $plan), 'meal_name', 'meal_key');
            if (!isset($meals[$plan['meal_key']])) {
                continue;
            }
            $pdo->beginTransaction();
            try {
                $claim->execute([$date, $plan['id'], $plan['meal_key'], $time, $date, $date]);
                if ($claim->rowCount()) {
                    Templates::notify($pdo, 'nutrition_meal_reminder', $plan['athlete_id'], null,
                        'nutrition_meal_reminder', ['meal' => $meals[$plan['meal_key']]], '/nutrition');
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }
    }
}
