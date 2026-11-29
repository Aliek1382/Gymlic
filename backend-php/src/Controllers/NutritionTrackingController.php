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
    private static function meals(PDO $pdo, array $plan): array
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
        Acl::require(Acl::isTrainerOf($user['id'], $params['id']));
        $stmt = Database::connection()->prepare("SELECT * FROM nutrition_assignments WHERE athlete_id=? AND trainer_id=?
            AND status='active' AND is_template=0 ORDER BY assigned_at DESC,id DESC LIMIT 1");
        $stmt->execute([$params['id'], $user['id']]);
        self::overview($stmt->fetch() ?: null, false);
    }

    private static function dates(array $plan, DateTimeImmutable $now, int $weeksAgo = 0): array
    {
        $day = $now->setTime(0, 0);
        $daysSinceSaturday = ((int) $day->format('w') + 1) % 7;
        $start = $day->modify('-' . ($daysSinceSaturday + 7 * $weeksAgo) . ' days');
        $dates = [];
        $last = $weeksAgo === 0 ? $daysSinceSaturday : 6;
        for ($i = 0; $i <= $last; $i++) {
            $date = $start->modify("+$i days")->format('Y-m-d');
            if ($date >= substr($plan['assigned_at'], 0, 10)) {
                $dates[] = $date;
            }
        }
        return $dates;
    }

    private static function overview(?array $plan, bool $own): void
    {
        if (!$plan || !self::ready()) {
            Response::ok(['available' => false]);
            return;
        }

        $pdo = Database::connection();
        $now = self::now();
        $weeksAgo = filter_var($_GET['weeks_ago'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 52]]);
        if ($weeksAgo === false) {
            Response::error(422, 'invalid_week', 'هفتهٔ انتخاب‌شده معتبر نیست.');
            return;
        }
        $dates = self::dates($plan, $now, $weeksAgo);
        $today = $now->format('Y-m-d');
        $stmt = $pdo->prepare('SELECT meal_key,logged_on,result,note FROM nutrition_meal_logs WHERE assignment_id=? AND logged_on BETWEEN ? AND ?');
        $stmt->execute([$plan['id'], $dates[0] ?? $today, $dates ? $dates[count($dates) - 1] : $today]);
        $logs = $stmt->fetchAll();
        $reminders = [];
        if ($own) {
            $stmt = $pdo->prepare('SELECT meal_key, TIME_FORMAT(remind_at,"%H:%i") FROM nutrition_meal_reminders WHERE assignment_id=?');
            $stmt->execute([$plan['id']]);
            $reminders = (object) $stmt->fetchAll(PDO::FETCH_KEY_PAIR);
        }
        Response::ok(['available' => true, 'title' => $plan['title'], 'dates' => $dates,
            'today' => $today, 'has_previous' => $weeksAgo < 52 && self::dates($plan, $now, $weeksAgo + 1) !== [], 'meals' => self::meals($pdo, $plan), 'logs' => $logs, 'reminders' => $reminders]);
    }

    private static function ownsMeal(array $params): array
    {
        $plan = self::ownedPlan($params['id']);
        if (!self::ready()) {
            Response::error(503, 'migration_required', 'ثبت وعده هنوز فعال نشده است.');
            exit;
        }
        Acl::require(in_array($params['meal'], array_column(self::meals(Database::connection(), $plan), 'meal_key'), true));
        return $plan;
    }

    public static function log(array $params): void
    {
        $plan = self::ownsMeal($params);
        $data = Validate::body();
        $date = $data['date'] ?? null;
        $result = $data['result'] ?? null;
        $note = $data['note'] ?? '';
        if (!array_key_exists('result', $data) || !in_array($date, self::dates($plan, self::now()), true) || !in_array($result, ['followed', 'changed', 'skipped', null], true)
            || !is_string($note) || mb_strlen($note) > 500) {
            Response::error(422, 'invalid_meal_log', 'تاریخ، نتیجه یا یادداشت وعده معتبر نیست.');
            return;
        }

        $pdo = Database::connection();
        $key = [$params['id'], $params['meal'], $date];
        if ($result === null) {
            $pdo->prepare('DELETE FROM nutrition_meal_logs WHERE assignment_id=? AND meal_key=? AND logged_on=?')->execute($key);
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
