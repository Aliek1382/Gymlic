<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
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
        $stmt = Database::connection()->prepare('SELECT assignment_id, performed_on, slot_key, exercise_key,
            exercise_name, actual_sets FROM exercise_logs WHERE athlete_id = ? ORDER BY performed_on DESC, exercise_name');
        $stmt->execute([$id]);
        $items = $stmt->fetchAll();
        foreach ($items as &$item) {
            $item['actual_sets'] = json_decode($item['actual_sets'], true);
        }
        Response::ok(['available' => true, 'items' => $items]);
    }

    public static function save(array $params): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT 1 FROM workout_assignments WHERE id = ? AND athlete_id = ? AND status = 'active'");
        $stmt->execute([$params['id'], $user['id']]);
        Acl::require((bool) $stmt->fetchColumn());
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
