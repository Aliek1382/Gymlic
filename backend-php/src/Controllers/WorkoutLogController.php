<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
use Gymlic\TrainingAdherence;
use Gymlic\TrainingWeek;
use Gymlic\Uuid;
use Gymlic\Validate;
use Gymlic\WorkoutPeriod;

final class WorkoutLogController
{
    /**
     * Logs from `from` onward, for the caller or for athletes they train.
     * `athlete_ids` serves the trainer's roster, where every row's streak is
     * computed at once rather than one request per athlete.
     */
    public static function list(): void
    {
        $user = Auth::requireUser();
        $from = $_GET['from'] ?? date('Y-m-d', strtotime('-12 weeks'));

        $ids = isset($_GET['athlete_ids']) && $_GET['athlete_ids'] !== ''
            ? explode(',', (string) $_GET['athlete_ids'])
            : [(string) ($_GET['athlete_id'] ?? $user['id'])];

        foreach ($ids as $athleteId) {
            Acl::require(
                $athleteId === $user['id'] || Acl::isTrainerOf($user['id'], $athleteId),
                'You cannot read this athlete\'s logs.'
            );
        }

        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $stmt = Database::connection()->prepare(
            "SELECT id, assignment_id, athlete_id, day_key, completed_on
             FROM workout_day_logs
             WHERE athlete_id IN ({$placeholders}) AND completed_on >= ?
             ORDER BY completed_on DESC"
        );
        $stmt->execute(array_merge($ids, [$from]));

        Response::ok(['items' => $stmt->fetchAll()]);
    }

    public static function weekly(): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT * FROM workout_assignments WHERE athlete_id=? AND status='active'
            AND is_template=0" . WorkoutPeriod::inEffectSql() . WorkoutPeriod::newestSql() . ' LIMIT 1');
        $stmt->execute([$user['id']]);
        $plan = $stmt->fetch();
        if (!$plan || InvoiceController::isLocked('workout_plan', $plan['id'])) {
            Response::ok(['summary' => null]);
            return;
        }
        $today = TrainingWeek::today();
        $stmt = $pdo->prepare('SELECT id,athlete_id,assignment_id,day_key,completed_on FROM workout_day_logs
            WHERE athlete_id=? AND assignment_id=? AND completed_on BETWEEN ? AND ?');
        $stmt->execute([$user['id'], $plan['id'], WorkoutPeriod::weekStart($plan, $today), $today]);
        $summary = TrainingAdherence::summary($pdo, [$plan], $stmt->fetchAll(), $today);
        Response::ok(['summary' => $summary[$user['id']]]);
    }

    public static function create(): void
    {
        $user = Auth::requireUser();
        $data = Validate::required(Validate::body(), ['assignment_id', 'day_key', 'completed_on']);

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT * FROM workout_assignments WHERE id = :id'
        );
        $stmt->execute(['id' => $data['assignment_id']]);
        $plan = $stmt->fetch();

        if ($plan === false) {
            Response::error(404, 'not_found', 'Plan not found.');
            return;
        }
        Acl::require($plan['athlete_id'] === $user['id'], 'Only the athlete can tick off their own days.');
        if (isset($plan['schedule_mode'])) {
            $date = $data['completed_on'];
            $days = TrainingAdherence::loadDays($pdo, [$plan['id']])[$plan['id']] ?? [];
            $allowed = [];
            if ($plan['status'] === 'active' && WorkoutPeriod::validDate($date) && $date <= TrainingWeek::today()
                && !InvoiceController::isLocked('workout_plan', $plan['id'])) {
                $allowed = array_filter(TrainingAdherence::sessions($plan, $days, $date),
                    static fn (array $session): bool => $session['released']);
            }
            if (!in_array($data['day_key'], array_column($allowed, 'key'), true)) {
                Response::error(422, 'workout_session_unavailable', 'ثبت این جلسه در تاریخ انتخاب‌شده در دسترس نیست.');
                return;
            }
        }

        // The unique key makes re-ticking the same day a no-op rather than an error.
        Database::connection()->prepare(
            'INSERT INTO workout_day_logs (id, assignment_id, athlete_id, day_key, completed_on)
             VALUES (:id, :assignment_id, :athlete_id, :day_key, :completed_on)
             ON DUPLICATE KEY UPDATE id = id'
        )->execute([
            'id'            => Uuid::v4(),
            'assignment_id' => $data['assignment_id'],
            'athlete_id'    => $user['id'],
            'day_key'       => (string) $data['day_key'],
            'completed_on'  => (string) $data['completed_on'],
        ]);

        Response::ok(['ok' => true], 201);
    }

    public static function remove(array $params): void
    {
        $user = Auth::requireUser();

        $stmt = Database::connection()->prepare(
            'DELETE FROM workout_day_logs WHERE id = :id AND athlete_id = :athlete_id'
        );
        $stmt->execute(['id' => $params['id'], 'athlete_id' => $user['id']]);

        if ($stmt->rowCount() === 0) {
            Response::error(404, 'not_found', 'Log entry not found.');
            return;
        }

        Response::ok(['ok' => true]);
    }
}
