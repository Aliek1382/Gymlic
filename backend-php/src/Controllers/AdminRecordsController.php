<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\AdminAccess;
use Gymlic\AdminRecordCatalog;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
use Gymlic\TrainingAdherence;
use Gymlic\TrainingWeek;
use Gymlic\Uuid;
use Gymlic\Validate;
use Gymlic\WorkoutPeriod;
use PDO;
use PDOException;
use Throwable;

final class AdminRecordsController
{
    private const PAGE_SIZE = 20;

    public static function sections(array $params): void
    {
        [$admin, $catalog] = self::scope($params);
        $sections = [];
        foreach ($catalog as $key => $record) {
            if (AdminAccess::can($admin, $record['permission'])) {
                $sections[] = ['key' => $key, 'label' => $record['label']];
            }
        }
        Response::ok(['sections' => $sections]);
    }

    public static function list(array $params): void
    {
        [, $record] = self::record($params);
        if (!self::ready($record)) {
            Response::ok(['available' => false, 'fields' => [], 'items' => [], 'has_more' => false]);
            return;
        }
        $page = max(1, min(5000, (int) ($_GET['page'] ?? 1)));
        $offset = self::PAGE_SIZE * ($page - 1);
        $pdo = Database::connection();
        $bindings = [$params['id']];
        $select = self::select($record);
        $query = is_string($_GET['q'] ?? null) ? trim(mb_substr($_GET['q'], 0, 100)) : '';
        $filter = '';
        if ($query !== '') {
            $filter = " AND CONCAT_WS(' ', {$record['title']}, {$record['detail']}) LIKE ? ESCAPE '!'";
            $bindings[] = '%' . strtr($query, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
        }
        $limit = self::PAGE_SIZE + 1;
        if ($params['resource'] === 'meal-reminders') {
            $meals = self::mealReminders($pdo, $params['id']);
            $matching = array_filter($meals, static fn (array $row): bool =>
                $query === '' || mb_stripos($row['title'] . ' ' . $row['detail'], $query) !== false);
            $rows = array_slice($matching, $offset, $limit);
        } else {
            $stmt = $pdo->prepare("{$select}{$filter} ORDER BY {$record['order']} LIMIT {$limit} OFFSET {$offset}");
            $stmt->execute($bindings);
            $rows = $stmt->fetchAll();
        }
        Response::ok([
            'available' => true,
            'fields' => $record['fields'],
            'items' => array_map(static fn (array $row): array => self::item($record, $row),
                array_values(array_slice($rows, 0, self::PAGE_SIZE))),
            'has_more' => count($rows) > self::PAGE_SIZE,
        ]);
    }

    /** A search limited to exercises visible to the athlete for a history correction. */
    public static function exercises(array $params): void
    {
        $params['resource'] = 'exercise-links';
        self::record($params);
        $q = is_string($_GET['q'] ?? null) ? trim(mb_substr($_GET['q'], 0, 100)) : '';
        $term = '%' . strtr($q, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
        $stmt = Database::connection()->prepare("SELECT id,name FROM exercises WHERE is_hidden=0 AND
            (created_by IS NULL OR created_by=?) AND (name LIKE ? ESCAPE '!' OR name_en LIKE ? ESCAPE '!')
            ORDER BY name,id LIMIT 30");
        $stmt->execute([$params['id'], $term, $term]);
        Response::ok(['items' => $stmt->fetchAll()]);
    }

    public static function update(array $params): void
    {
        [$admin, $record] = self::record($params);
        if (!self::ready($record)) {
            Response::error(503, 'migration_required', 'ابتدا به‌روزرسانی مربوط به این قابلیت را در پنل مدیریت اجرا کنید.');
            return;
        }
        $data = Validate::body();
        $identity = $data['key'] ?? null;
        $changes = $data['changes'] ?? null;
        $version = $data['version'] ?? null;
        if (!is_array($identity) || !is_array($changes) || !$changes || !is_string($version)
            || count($identity) !== count($record['keys']) || array_diff_key($changes, $record['fields'])) {
            Response::error(422, 'invalid_record', 'شناسه یا فیلدهای اصلاح معتبر نیستند.');
            return;
        }
        $bindings = [$params['id']];
        $match = [];
        foreach ($record['keys'] as $key => $column) {
            if (!is_string($identity[$key] ?? null) || strlen($identity[$key]) > 800) {
                Response::error(422, 'invalid_key', 'شناسهٔ رکورد معتبر نیست.');
                return;
            }
            $match[] = "{$column} = ?";
            $bindings[] = $identity[$key];
        }

        $pdo = Database::connection();
        $pdo->beginTransaction();
        try {
            if ($params['resource'] === 'meal-reminders') {
                $rows = self::mealReminders($pdo, $params['id'], true);
                $row = $rows[$identity['meal_key']] ?? null;
                if ($row && $row['key_assignment_id'] !== $identity['assignment_id']) $row = null;
            } else {
                $stmt = $pdo->prepare(self::select($record) . ' AND ' . implode(' AND ', $match) . ' LIMIT 1 FOR UPDATE');
                $stmt->execute($bindings);
                $row = $stmt->fetch();
            }
            if (!$row) {
                $pdo->rollBack();
                Response::error(404, 'record_not_found', 'رکوردی برای این حساب پیدا نشد.');
                return;
            }
            $item = self::item($record, $row);
            if (!hash_equals($item['version'], $version)) {
                $pdo->rollBack();
                Response::error(409, 'record_changed', 'این رکورد تغییر کرده است. آخرین نسخه را دوباره باز کنید.');
                return;
            }
            foreach ($changes as $key => &$value) {
                $field = $record['fields'][$key];
                if (in_array($key, $item['readonly'], true) || !self::validate($field, $value)) {
                    $pdo->rollBack();
                    Response::error(422, 'invalid_field', 'مقدار «' . $field['label'] . '» معتبر نیست یا قابل تغییر نیست.');
                    return;
                }
            }
            unset($value);
            $changes = array_filter($changes, static fn ($value, $key) => $value !== $item['values'][$key], ARRAY_FILTER_USE_BOTH);
            $error = self::validateRecord($pdo, $params, $row, $changes, $item['values']);
            if ($error !== null) {
                $pdo->rollBack();
                Response::error(422, 'invalid_record', $error);
                return;
            }
            if ($changes !== []) {
                self::write($pdo, $record, $params['id'], $item['key'], $changes, $item['values']);
                $isClub = $params['scope'] === 'clubs';
                AdminController::logActivity($pdo, $isClub ? $params['id'] : null, $admin['id'],
                    $isClub ? $row['subject_id'] : $params['id'], 'managed_record_updated', [
                        'resource' => $params['resource'],
                        'record_label' => $record['label'],
                        'record' => $item['key']['id'] ?? $item['key']['assignment_id'] ?? $item['key']['relation_id'] ?? null,
                        'fields' => array_keys($changes),
                    ]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof PDOException && (string) $e->getCode() === '23000') {
                Response::error(409, 'conflicting_record', 'رکورد دیگری با این مشخصات وجود دارد یا مقصد دیگر در دسترس نیست.');
                return;
            }
            throw $e;
        }
        Response::ok(['ok' => true]);
    }

    private static function scope(array $params): array
    {
        $scope = $params['scope'];
        $permissions = match ($scope) {
            'athletes' => AdminRecordCatalog::ATHLETE_PERMISSIONS,
            'clubs' => ['clubs.memberships'],
            default => [],
        };
        if (!$permissions) {
            Response::error(404, 'not_found', 'این بخش در دسترس نیست.');
            exit;
        }
        $admin = Auth::requireAdmin($permissions);
        header('Cache-Control: private, no-store');
        $pdo = Database::connection();
        $stmt = $pdo->prepare($scope === 'clubs' ? 'SELECT id FROM clubs WHERE id=?'
            : "SELECT * FROM profiles WHERE id=? AND account_type='athlete'");
        $stmt->execute([$params['id']]);
        $target = $stmt->fetch();
        if (!$target) {
            Response::error(404, 'not_found', 'حساب پیدا نشد.');
            exit;
        }
        if ($scope === 'athletes' && AdminAccess::isAdminAccount($target) && !AdminAccess::can($admin, AdminAccess::SUPER)) {
            Response::error(403, 'permission_denied', 'اصلاح داده‌ٔ حساب مدیر به دسترسی مدیر کل نیاز دارد.');
            exit;
        }
        return [$admin, AdminRecordCatalog::forScope($scope)];
    }

    private static function record(array $params): array
    {
        [$admin, $catalog] = self::scope($params);
        $record = $catalog[$params['resource']] ?? null;
        if (!$record) {
            Response::error(404, 'not_found', 'این نوع رکورد در دسترس نیست.');
            exit;
        }
        if (!AdminAccess::can($admin, $record['permission'])) {
            Response::error(403, 'permission_denied', 'نقش مدیریتی شما به این بخش دسترسی ندارد.');
            exit;
        }
        return [$admin, $record];
    }

    private static function ready(array $record): bool
    {
        if (!Database::hasTable($record['table'])) {
            return false;
        }
        foreach ($record['needs'] as [$table, $column]) {
            if (!Database::hasColumn($table, $column)) {
                return false;
            }
        }
        return true;
    }

    private static function select(array $record): string
    {
        $parts = ["{$record['title']} AS title", "{$record['detail']} AS detail"];
        foreach ($record['keys'] as $key => $column) {
            $parts[] = "{$column} AS key_{$key}";
        }
        foreach (array_keys($record['fields']) as $field) {
            $parts[] = "r.`{$field}`";
        }
        foreach ($record['extra'] as $key => $value) {
            $parts[] = "{$value} AS {$key}";
        }
        if ($record['subject'] !== null) {
            $parts[] = "{$record['subject']} AS subject_id";
        }
        return 'SELECT ' . implode(', ', $parts) . " FROM {$record['source']} WHERE {$record['owner']}";
    }

    private static function item(array $record, array $row): array
    {
        $key = [];
        foreach (array_keys($record['keys']) as $name) {
            $key[$name] = (string) $row['key_' . $name];
        }
        $values = [];
        foreach ($record['fields'] as $name => $field) {
            $value = $row[$name] ?? $record['defaults'][$name] ?? null;
            $values[$name] = $value === null ? null : match ($field['type']) {
                'bool' => (bool) $value,
                'number' => $field['precision'] ? (float) $value : (int) $value,
                'choice' => (string) $value,
                'sets', 'weekdays' => is_string($value) ? (json_decode($value, true) ?? []) : $value,
                'time' => substr((string) $value, 0, 5),
                default => $value,
            };
        }
        $readonly = [];
        if ($record['table'] === 'workout_assignments') {
            if (($row['builder_mode'] ?? null) === 'structured') $readonly[] = 'description';
            if (array_key_exists('release_mode', $values) && !isset($row['schedule_mode'])) {
                array_push($readonly, 'schedule_mode', 'starts_on', 'release_mode');
            }
        }
        return ['key' => $key, 'title' => $row['title'], 'detail' => $row['detail'], 'values' => $values,
            'readonly' => $readonly, 'version' => hash('sha256', json_encode([$key, $values, $readonly], JSON_THROW_ON_ERROR))];
    }

    private static function validate(array $field, mixed &$value): bool
    {
        if ($value === null) return $field['nullable'];
        switch ($field['type']) {
            case 'text':
            case 'textarea':
                if (!is_string($value)) return false;
                $value = trim($value);
                return ($value !== '' || $field['nullable'] || $field['empty']) && mb_strlen($value) <= $field['maxLength'];
            case 'number':
                if ((!is_int($value) && !is_float($value)) || !is_finite((float) $value)
                    || $value < $field['min'] || $value > $field['max']) return false;
                if (!$field['precision'] && (int) $value !== $value) return false;
                $value = $field['precision'] ? round((float) $value, $field['precision']) : $value;
                return true;
            case 'bool':
                return is_bool($value);
            case 'choice':
                return in_array($value, array_column($field['options'], 'value'), true);
            case 'date':
                return is_string($value) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts)
                    && (int) $parts[1] >= 1000 && checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]);
            case 'time':
                return is_string($value) && preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $value) === 1;
            case 'weekdays':
                return is_array($value) && array_is_list($value) && count($value) <= 7
                    && !array_filter($value, static fn ($day): bool => !in_array($day, TrainingWeek::WEEKDAYS, true));
            case 'sets':
                if (!is_array($value) || !array_is_list($value) || count($value) > 100) return false;
                $clean = [];
                foreach ($value as $set) {
                    if (!is_array($set)) return false;
                    $kg = $set['kg'] ?? null;
                    $reps = $set['reps'] ?? null;
                    if ((!is_float($kg) && !is_int($kg)) || !is_finite((float) $kg) || $kg < 0 || $kg > 2000
                        || !is_int($reps) || $reps < 1 || $reps > 1000) return false;
                    $clean[] = ['kg' => round($kg, 2), 'reps' => $reps];
                }
                $value = $clean;
                return true;
            case 'exercise':
                return is_string($value) && preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $value) === 1;
        }
        return false;
    }

    private static function validateRecord(PDO $pdo, array $params, array $row, array &$changes, array $saved): ?string
    {
        $next = $changes + $saved;
        switch ($params['resource']) {
            case 'measurements':
                if (!array_filter(array_diff_key($next, ['note' => true]), static fn ($value) => $value !== null)) {
                    return 'دست‌کم یک اندازه‌گیری را وارد کنید.';
                }
                break;
            case 'goals':
                if ($row['metric'] !== 'performance' && $next['target'] > 999.9) return 'مقدار هدف بدنی معتبر نیست.';
                if (isset($changes['due_on']) && $changes['due_on'] < TrainingWeek::today()) return 'مهلت هدف گذشته است.';
                if ($row['metric'] !== 'performance' && isset($changes['target'])) {
                    $changes['target'] = round($changes['target'], 1);
                    if ($changes['target'] <= 0) return 'مقدار هدف بدنی باید بیشتر از صفر باشد.';
                }
                break;
            case 'workout-plans':
                if (array_intersect_key($changes, ['schedule_mode' => true, 'starts_on' => true, 'release_mode' => true])) {
                    if (!$next['starts_on'] || ($next['schedule_mode'] === 'weekly' && $next['release_mode'] !== 'all')) {
                        return 'تاریخ شروع و شیوهٔ انتشار باید با نوع برنامه سازگار باشند.';
                    }
                    if (self::workoutHasHistory($pdo, $row['key_id'])) {
                        return 'برنامه سابقهٔ اجرا دارد. تاریخ و شیوهٔ انتشار قفل‌اند تا گزارش تمرین تغییر نکند.';
                    }
                    if ($row['plan_status'] !== 'draft') {
                        return WorkoutPeriod::publicationError($pdo, $row['key_id'], $next);
                    }
                }
                break;
            case 'workout-sessions':
                if (isset($row['schedule_mode'])) {
                    $weekday = TrainingWeek::headingWeekday($next['day_name'] ?? '');
                    if ($weekday === null || $next['week_number'] > ($row['schedule_mode'] === 'weekly' ? 1 : 4)) {
                        return 'عنوان باید با نام روز هفته شروع شود و شمارهٔ هفته در بازهٔ برنامه باشد.';
                    }
                    if (($next['week_number'] !== $saved['week_number']
                        || $weekday !== TrainingWeek::headingWeekday($saved['day_name'] ?? ''))
                        && self::workoutHasHistory($pdo, $row['assignment_id'])) {
                        return 'تاریخ جلسهٔ برنامه‌ای که سابقهٔ اجرا دارد قابل جابه‌جایی نیست.';
                    }
                }
                break;
            case 'workout-completions':
                if (!isset($changes['completed_on'])) break;
                $date = $changes['completed_on'];
                if ($date > TrainingWeek::today()) return 'ثبت تمرین در آینده معتبر نیست.';
                $stmt = $pdo->prepare('SELECT * FROM workout_assignments WHERE id=?');
                $stmt->execute([$row['assignment_id']]);
                $plan = $stmt->fetch();
                if (isset($plan['schedule_mode']) && class_exists(WorkoutPeriod::class)) {
                    $days = TrainingAdherence::loadDays($pdo, [$plan['id']])[$plan['id']] ?? [];
                    $released = array_filter(TrainingAdherence::sessions($plan, $days, $date),
                        static fn (array $session): bool => $session['released']);
                    if (!in_array($row['day_key'], array_column($released, 'key'), true)) {
                        return 'جلسه در تاریخ انتخاب‌شده جزو برنامهٔ منتشرشده نیست.';
                    }
                }
                break;
            case 'meal-results':
                if ($next['result'] !== 'changed' && $next['note'] !== '') $changes['note'] = '';
                break;
            case 'exercise-links':
                if (isset($changes['exercise_id'])) {
                    $stmt = $pdo->prepare('SELECT 1 FROM exercises WHERE id=? AND is_hidden=0 AND (created_by IS NULL OR created_by=?)');
                    $stmt->execute([$changes['exercise_id'], $params['id']]);
                    if (!$stmt->fetchColumn()) return 'حرکت انتخاب‌شده برای ورزشکار در دسترس نیست.';
                }
                break;
        }
        return null;
    }

    private static function mealReminders(PDO $pdo, string $athleteId, bool $lock = false): array
    {
        $stmt = $pdo->prepare("SELECT * FROM nutrition_assignments
            WHERE athlete_id=? AND status='active' AND is_template=0 ORDER BY assigned_at DESC,id DESC LIMIT 1"
            . ($lock ? ' FOR UPDATE' : ''));
        $stmt->execute([$athleteId]);
        $plan = $stmt->fetch();
        if (!$plan || InvoiceController::isLocked('nutrition_plan', $plan['id'])) return [];
        $stmt = $pdo->prepare('SELECT meal_key,remind_at FROM nutrition_meal_reminders WHERE assignment_id=?'
            . ($lock ? ' FOR UPDATE' : ''));
        $stmt->execute([$plan['id']]);
        $times = $stmt->fetchAll(PDO::FETCH_KEY_PAIR);
        $rows = [];
        foreach (NutritionTrackingController::meals($pdo, $plan) as $meal) {
            $key = $meal['meal_key'];
            $rows[$key] = [
                'key_assignment_id' => $plan['id'], 'key_meal_key' => $key,
                'title' => $meal['meal_name'], 'detail' => $plan['title'], 'remind_at' => $times[$key] ?? null,
            ];
        }
        return $rows;
    }

    private static function workoutHasHistory(PDO $pdo, string $assignment): bool
    {
        foreach (['workout_day_logs', 'exercise_logs'] as $table) {
            if (!Database::hasTable($table)) continue;
            $stmt = $pdo->prepare("SELECT 1 FROM {$table} WHERE assignment_id=? LIMIT 1");
            $stmt->execute([$assignment]);
            if ($stmt->fetchColumn()) return true;
        }
        return false;
    }

    private static function write(PDO $pdo, array $record, string $owner, array $keys, array $changes, array $saved): void
    {
        foreach ($record['fixed'] as $key) {
            $keys[$key] = $owner;
        }
        $table = $record['table'];
        if ($record['defaults'] !== null) {
            $values = $keys + $changes + $saved;
            if ($table === 'assessment_reminders') $values['id'] = Uuid::v4();
            $columns = implode(',', array_map(static fn (string $key): string => "`{$key}`", array_keys($values)));
            $bind = implode(',', array_fill(0, count($values), '?'));
            $set = implode(',', array_map(static fn (string $key): string => "`{$key}`=VALUES(`{$key}`)", array_keys($changes)));
            $pdo->prepare("INSERT INTO {$table} ({$columns}) VALUES ({$bind}) ON DUPLICATE KEY UPDATE {$set}")
                ->execute(array_values(array_map(self::databaseValue(...), $values)));
            return;
        }
        $set = implode(',', array_map(static fn (string $key): string => "`{$key}`=?", array_keys($changes)));
        $where = implode(' AND ', array_map(static fn (string $key): string => "`{$key}`=?", array_keys($keys)));
        $pdo->prepare("UPDATE {$table} SET {$set} WHERE {$where}")
            ->execute([...array_values(array_map(self::databaseValue(...), $changes)), ...array_values($keys)]);
    }

    private static function databaseValue(mixed $value): mixed
    {
        return match (true) {
            is_bool($value) => (int) $value,
            is_array($value) => json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            default => $value,
        };
    }
}
