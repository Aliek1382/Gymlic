<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\ExerciseHistoryLinks;
use Gymlic\Limits;
use Gymlic\Response;
use Gymlic\TrainingWeek;
use Gymlic\Uuid;
use Gymlic\Validate;
use PDO;

final class ProgressGoalController
{
    private const MEASUREMENTS = ['weight' => 'weight_kg', 'waist' => 'waist_cm', 'chest' => 'chest_cm'];

    private static function authorize(string $athleteId, bool $write = false): void
    {
        $user = Auth::requireUser();
        if ($user['id'] === $athleteId) {
            Acl::require($user['account_type'] === 'athlete');
            return;
        }
        Acl::require(Acl::isTrainerOf($user['id'], $athleteId));
        if ($write) {
            Limits::requireWritable($user['id'], $athleteId);
        }
    }

    private static function ready(): void
    {
        if (!Database::hasTable('progress_goals')) {
            Response::error(503, 'migration_required', 'هدف‌گذاری هنوز فعال نشده است.');
            exit;
        }
    }

    private static function exerciseSets(PDO $pdo, string $athleteId): array
    {
        if (!Database::hasTable('exercise_logs')) {
            return [];
        }
        $stmt = $pdo->prepare('SELECT exercise_key, exercise_name, performed_on, actual_sets FROM exercise_logs
            WHERE athlete_id=? AND performed_on<=? ORDER BY performed_on, assignment_id, slot_key');
        $stmt->execute([$athleteId, TrainingWeek::today()]);
        $links = ExerciseHistoryLinks::forAthlete($pdo, $athleteId);
        $exercises = [];
        foreach ($stmt->fetchAll() as $row) {
            foreach (json_decode($row['actual_sets'], true) ?? [] as $set) {
                $link = $links[$row['exercise_key']] ?? null;
                $key = $link['id'] ?? $row['exercise_key'];
                $exercises[$key]['name'] = $link['name'] ?? $row['exercise_name'];
                $exercises[$key]['sets'][$set['reps']][] = ['on' => $row['performed_on'], 'value' => (float)$set['kg']];
            }
        }
        return $exercises;
    }

    private static function measurements(PDO $pdo, string $athleteId): array
    {
        $stmt = $pdo->prepare('SELECT id, weight_kg, waist_cm, chest_cm, recorded_at FROM measurements
            WHERE athlete_id=? ORDER BY recorded_at, id');
        $stmt->execute([$athleteId]);
        return $stmt->fetchAll();
    }

    private static function state(array $goal, array $measurements, array $exercises, array $links): array
    {
        $baseline = $goal['baseline'] !== null ? (float)$goal['baseline'] : null;
        $target = (float)$goal['target'];
        $current = null;

        if ($goal['metric'] === 'performance') {
            $link = $links[$goal['exercise_key']] ?? null;
            $key = $link['id'] ?? $goal['exercise_key'];
            $goal['exercise_name'] = $link['name'] ?? $goal['exercise_name'];
            foreach ($exercises[$key]['sets'][$goal['reps']] ?? [] as $set) {
                if ($set['on'] >= $goal['started_on']) {
                    $baseline ??= $set['value'];
                    $current = max($current ?? 0, $set['value']);
                }
            }
        } else {
            $column = self::MEASUREMENTS[$goal['metric']];
            foreach ($measurements as $row) {
                if ($row[$column] !== null && $row[$column] > 0 && ($row['recorded_at'] > $goal['created_at']
                    || ($row['recorded_at'] === $goal['created_at'] && $row['id'] !== $goal['baseline_measurement_id']))) {
                    $baseline ??= (float)$row[$column];
                    $current = (float)$row[$column];
                }
            }
        }

        $percent = null;
        $remaining = null;
        if ($baseline !== null && $current !== null) {
            $direction = $goal['metric'] === 'performance' || $target >= $baseline ? 1 : -1;
            $remaining = max(0, ($target - $current) * $direction);
            $distance = ($target - $baseline) * $direction;
            $percent = $remaining <= 0 ? 100 : ($distance > 0
                ? min(99, max(0, (int)round(100 * ($current - $baseline) * $direction / $distance)))
                : 0);
        }

        return array_replace($goal, [
            'baseline' => $baseline, 'current' => $current, 'target' => $target,
            'reps' => $goal['reps'] !== null ? (int)$goal['reps'] : null,
            'percent' => $percent, 'remaining' => $remaining !== null ? round($remaining, 2) : null,
        ]);
    }

    public static function list(array $params): void
    {
        $id = $params['id'];
        self::authorize($id);
        if (!Database::hasTable('progress_goals')) {
            Response::ok(['available' => false]);
            return;
        }
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM progress_goals WHERE athlete_id=? ORDER BY created_at DESC, id DESC');
        $stmt->execute([$id]);
        $exercises = self::exerciseSets($pdo, $id);
        $measurements = self::measurements($pdo, $id);
        $links = ExerciseHistoryLinks::forAthlete($pdo, $id);
        $choices = [];
        foreach ($exercises as $key => $exercise) {
            $choices[] = ['key' => (string)$key, 'name' => $exercise['name']];
        }
        Response::ok(['available' => true, 'today' => TrainingWeek::today(), 'exercises' => $choices,
            'items' => array_map(static fn (array $goal) => self::state($goal, $measurements, $exercises, $links), $stmt->fetchAll())]);
    }

    private static function target(array $data, string $metric): ?float
    {
        $number = $data['target'] ?? null;
        $max = $metric === 'performance' ? 2000 : 999.9;
        if ((!is_int($number) && !is_float($number)) || $number <= 0 || $number > $max) {
            return null;
        }
        $value = round((float)$number, $metric === 'performance' ? 2 : 1);
        return $value > 0 ? $value : null;
    }

    private static function dueDate(mixed $date): bool
    {
        if ($date === null) {
            return true;
        }
        return is_string($date) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
            && checkdate((int)substr($date, 5, 2), (int)substr($date, 8, 2), (int)substr($date, 0, 4));
    }

    public static function create(array $params): void
    {
        $id = $params['id'];
        self::authorize($id, true);
        self::ready();
        $data = Validate::body();
        $metric = $data['metric'] ?? '';
        if (!is_string($metric) || (!isset(self::MEASUREMENTS[$metric]) && $metric !== 'performance')) {
            Response::error(422, 'invalid_metric', 'شاخص هدف معتبر نیست.');
            return;
        }
        $today = TrainingWeek::today();
        $target = self::target($data, $metric);
        $date = $data['due_on'] ?? null;
        if ($target === null || !self::dueDate($date) || ($date !== null && $date < $today)) {
            Response::error(422, 'invalid_goal', 'مقدار هدف یا مهلت معتبر نیست.');
            return;
        }

        $pdo = Database::connection();
        $baseline = $baselineId = $exercise = $name = $reps = null;
        if ($metric === 'performance') {
            $exercise = $data['exercise_key'] ?? null;
            $reps = $data['reps'] ?? null;
            $exercises = self::exerciseSets($pdo, $id);
            if (!is_string($exercise) || !isset($exercises[$exercise]) || !is_int($reps) || $reps < 1 || $reps > 1000) {
                Response::error(422, 'invalid_exercise', 'حرکتی از سابقه و تعداد تکرار معتبر انتخاب کنید.');
                return;
            }
            $name = $exercises[$exercise]['name'];
            $sets = $exercises[$exercise]['sets'][$reps] ?? [];
            $baseline = $sets ? max(array_column($sets, 'value')) : null;
        } else {
            $column = self::MEASUREMENTS[$metric];
            $stmt = $pdo->prepare("SELECT id, $column FROM measurements WHERE athlete_id=? AND $column>0
                ORDER BY recorded_at DESC,id DESC LIMIT 1");
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if ($row) {
                $baseline = (float)$row[$column];
                $baselineId = $row['id'];
            }
        }

        $goal = Uuid::v4();
        $pdo->prepare('INSERT INTO progress_goals (id, athlete_id, metric, exercise_key, exercise_name, reps, baseline, baseline_measurement_id, target, due_on, started_on)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)')->execute([$goal, $id, $metric, $exercise, $name, $reps, $baseline, $baselineId, $target, $date, $today]);
        Response::ok(['id' => $goal], 201);
    }

    public static function update(array $params): void
    {
        self::authorize($params['id'], true);
        self::ready();
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT metric, due_on FROM progress_goals WHERE id=? AND athlete_id=?');
        $stmt->execute([$params['goal'], $params['id']]);
        $goal = $stmt->fetch();
        if (!$goal) {
            Response::error(404, 'not_found', 'هدف پیدا نشد.');
            return;
        }
        $data = Validate::body();
        $target = self::target($data, $goal['metric']);
        $date = $data['due_on'] ?? null;
        if ($target === null || !self::dueDate($date) || ($date !== null && $date < TrainingWeek::today() && $date !== $goal['due_on'])) {
            Response::error(422, 'invalid_goal', 'مقدار هدف یا مهلت معتبر نیست.');
            return;
        }
        $pdo->prepare('UPDATE progress_goals SET target=?, due_on=? WHERE id=? AND athlete_id=?')
            ->execute([$target, $date, $params['goal'], $params['id']]);
        Response::ok(['ok' => true]);
    }

    public static function delete(array $params): void
    {
        self::authorize($params['id'], true);
        self::ready();
        Database::connection()->prepare('DELETE FROM progress_goals WHERE id=? AND athlete_id=?')
            ->execute([$params['goal'], $params['id']]);
        Response::ok(['ok' => true]);
    }
}
