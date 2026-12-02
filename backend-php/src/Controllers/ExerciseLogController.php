<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\ExerciseHistoryLinks;
use Gymlic\Limits;
use Gymlic\Response;
use Gymlic\TrainingAdherence;
use Gymlic\TrainingWeek;
use Gymlic\Validate;

final class ExerciseLogController
{
    public static function list(array $params): void
    {
        $user = Auth::requireUser();
        $id = $params['id'];
        Acl::require($id === $user['id'] || Acl::isTrainerOf($user['id'], $id));
        if (!Database::hasTable('exercise_logs')) {
            Response::ok(['available' => false, 'items' => []]);
            return;
        }
        $pdo = Database::connection();
        $links = ExerciseHistoryLinks::forAthlete($pdo, $id);
        $stmt = $pdo->prepare('SELECT assignment_id, performed_on, slot_key, exercise_key,
            exercise_name, actual_sets FROM exercise_logs WHERE athlete_id = ? ORDER BY performed_on DESC, exercise_name');
        $stmt->execute([$id]);
        $items = $stmt->fetchAll();
        foreach ($items as &$item) {
            $item['actual_sets'] = json_decode($item['actual_sets'], true);
            $item['canonical_key'] = $links[$item['exercise_key']]['id'] ?? $item['exercise_key'];
            $item['linked_name'] = $links[$item['exercise_key']]['name'] ?? null;
        }
        Response::ok(['available' => true, 'items' => $items,
            'links_available' => Database::hasTable('exercise_history_links'), 'links' => (object)$links]);
    }

    private static function historyOwner(string $id, bool $write = false): array
    {
        $user = Auth::requireUser();
        Acl::require($id === $user['id'] || Acl::isTrainerOf($user['id'], $id));
        if ($write && $id !== $user['id']) {
            Limits::requireWritable($user['id'], $id);
        }
        return $user;
    }

    public static function linkCandidates(array $params): void
    {
        $user = self::historyOwner($params['id']);
        $q = is_string($_GET['q'] ?? null) ? trim($_GET['q']) : '';
        $term = '%' . strtr(mb_substr($q, 0, 100), ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
        $stmt = Database::connection()->prepare("SELECT id,name,muscle_group FROM exercises
            WHERE is_hidden=0 AND (created_by IS NULL OR created_by=?)
            AND (name LIKE ? ESCAPE '!' OR name_en LIKE ? ESCAPE '!') ORDER BY name,id LIMIT 30");
        $stmt->execute([$user['id'], $term, $term]);
        Response::ok(['items' => $stmt->fetchAll()]);
    }

    public static function linkHistory(array $params): void
    {
        $id = $params['id'];
        $user = self::historyOwner($id, true);
        if (!Database::hasTable('exercise_history_links') || !Database::hasTable('exercise_logs')) {
            Response::error(503, 'migration_required', 'اتصال سابقهٔ حرکت هنوز فعال نشده است.');
            return;
        }

        $data = Validate::body();
        $key = $data['legacy_key'] ?? null;
        $exerciseId = $data['exercise_id'] ?? null;
        if (!is_string($key) || trim($key) === '' || mb_strlen($key) > 200
            || !array_key_exists('exercise_id', $data)
            || ($exerciseId !== null && (!is_string($exerciseId) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $exerciseId)))) {
            Response::error(422, 'invalid_link', 'حرکت یا مقصد اتصال معتبر نیست.');
            return;
        }
        $pdo = Database::connection();
        if ($exerciseId === null) {
            $pdo->prepare('DELETE FROM exercise_history_links WHERE athlete_id=? AND legacy_key=?')->execute([$id, $key]);
        } else {
            // Structured keys are exercise IDs and never act as aliases for another exercise.
            if (preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iD', $key)) {
                Response::error(422, 'invalid_legacy_key', 'فقط حرکت‌های متنی را می‌توان متصل کرد.');
                return;
            }
            $log = $pdo->prepare('SELECT 1 FROM exercise_logs WHERE athlete_id=? AND BINARY exercise_key=? LIMIT 1');
            $log->execute([$id, $key]);
            $target = $pdo->prepare('SELECT 1 FROM exercises WHERE id=? AND is_hidden=0 AND (created_by IS NULL OR created_by=?)');
            $target->execute([$exerciseId, $user['id']]);
            Acl::require((bool)$log->fetchColumn() && (bool)$target->fetchColumn());
            $pdo->prepare('INSERT INTO exercise_history_links (athlete_id,legacy_key,exercise_id) VALUES (?,?,?)
                ON DUPLICATE KEY UPDATE exercise_id=VALUES(exercise_id)')->execute([$id, $key, $exerciseId]);
        }
        Response::ok(['ok' => true]);
    }

    public static function save(array $params): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT * FROM workout_assignments WHERE id = ? AND athlete_id = ? AND status = 'active'");
        $stmt->execute([$params['id'], $user['id']]);
        $plan = $stmt->fetch();
        Acl::require($plan !== false);
        if (!Database::hasTable('exercise_logs')) {
            Response::error(503, 'migration_required', 'به‌روزرسانی دیتابیس ثبت ست‌ها لازم است.');
            return;
        }
        $data = Validate::body();
        $day = $data['performed_on'] ?? '';
        $slot = $data['slot_key'] ?? '';
        $name = $data['exercise_name'] ?? '';
        $key = $data['exercise_key'] ?? '';
        $sets = $data['actual_sets'] ?? null;
        $done = $data['done'] ?? null;
        if (!is_string($day) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $day)
            || !checkdate((int) substr($day,5,2), (int) substr($day,8,2), (int) substr($day,0,4))
            || !is_string($slot) || ($slot === '' || mb_strlen($slot) > 255)
            || !is_string($name) || trim($name) === '' || mb_strlen($name) > 200
            || !is_string($key) || trim($key) === '' || mb_strlen($key) > 200
            || !is_bool($done) || !is_array($sets) || !array_is_list($sets) || count($sets) > 100) {
            Response::error(422, 'invalid_log', 'اطلاعات ثبت حرکت معتبر نیست.');
            return;
        }
        if (isset($plan['schedule_mode'])) {
            $entry = $pdo->prepare('SELECT e.day_id FROM workout_plan_exercises e
                JOIN workout_plan_days d ON d.id=e.day_id WHERE e.id=? AND d.assignment_id=?');
            $entry->execute([$slot, $plan['id']]);
            $dayId = $entry->fetchColumn();
            $days = TrainingAdherence::loadDays($pdo, [$plan['id']])[$plan['id']] ?? [];
            $released = array_filter(TrainingAdherence::sessions($plan, $days, $day),
                static fn (array $session): bool => $session['released']);
            if ($dayId === false || $day > TrainingWeek::today()
                || !in_array('day:' . $dayId, array_column($released, 'key'), true)
                || InvoiceController::isLocked('workout_plan', $plan['id'])) {
                Response::error(422, 'workout_session_unavailable', 'ثبت حرکت این جلسه در تاریخ انتخاب‌شده در دسترس نیست.');
                return;
            }
        }
        $clean = [];
        foreach ($sets as $set) {
            $kg = $set['kg'] ?? null;
            $reps = $set['reps'] ?? null;
            if ((!is_int($kg) && !is_float($kg)) || $kg < 0 || $kg > 2000
                || !is_int($reps) || $reps < 1 || $reps > 1000) {
                Response::error(422, 'invalid_set', 'وزنه یا تعداد تکرار معتبر نیست.');
                return;
            }
            $clean[] = ['kg' => round($kg, 2), 'reps' => $reps];
        }
        $identity = [$user['id'], $day, $params['id'], $slot];
        if ($done) {
            $pdo->prepare('INSERT INTO exercise_logs
                (athlete_id, performed_on, assignment_id, slot_key, exercise_key, exercise_name, actual_sets)
                VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE actual_sets = VALUES(actual_sets)')
                ->execute([...$identity, $key, $name, json_encode($clean)]);
        } else {
            $pdo->prepare('DELETE FROM exercise_logs WHERE athlete_id = ? AND performed_on = ? AND assignment_id = ? AND slot_key = ?')
                ->execute($identity);
        }
        Response::ok(['ok' => true]);
    }
}
