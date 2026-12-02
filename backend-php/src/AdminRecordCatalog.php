<?php
declare(strict_types=1);

namespace Gymlic;

/** Fixed SQL sources and editable fields for corrective work in the admin panel. */
final class AdminRecordCatalog
{
    public const ATHLETE_PERMISSIONS = ['athletes.progress', 'athletes.training', 'athletes.nutrition', 'athletes.followups'];

    public static function forScope(string $scope): array
    {
        $name = self::name('p');
        $trainer = self::name('t');
        $weekdays = array_combine(array_map('strval', range(0, 6)), TrainingWeek::WEEKDAYS);
        $hasPeriods = class_exists(WorkoutPeriod::class) && WorkoutPeriod::ready();
        $workoutFields = [
            'title' => self::text('عنوان برنامه', 255),
            'description' => self::text('متن برنامهٔ دستی', 12000, true, 'textarea'),
        ];
        if ($hasPeriods) {
            $workoutFields += [
                'schedule_mode' => self::choice('بازهٔ برنامه', ['weekly' => 'هفتگی تکرارشونده', 'four_week' => 'چهار‌هفته‌ای']),
                'starts_on' => self::field('تاریخ شروع', 'date'),
                'release_mode' => self::choice('شیوهٔ نمایش', ['all' => 'یکجا', 'weekly' => 'هفته‌به‌هفته', 'daily' => 'روزبه‌روز']),
            ];
        }

        if ($scope === 'clubs') {
            return ['membership' => self::record('clubs.memberships', 'عضویت ورزشکاران', 'memberships',
                "memberships r JOIN profiles p ON p.id=r.user_id", "r.club_id=? AND r.role='athlete'",
                ['id' => 'r.id'], $name, 'r.expires_at', 'r.expires_at IS NULL,r.expires_at,r.id', [
                    'status' => self::choice('وضعیت', ['active' => 'فعال', 'pending' => 'در انتظار', 'suspended' => 'تعلیق']),
                    'expires_at' => self::field('تاریخ پایان', 'date', true),
                ], subject: 'r.user_id')];
        }

        return [
            'measurements' => self::record('athletes.progress', 'اندازه‌گیری بدن', 'measurements', 'measurements r',
                'r.athlete_id=?', ['id' => 'r.id'], "'اندازه‌گیری بدن'", 'r.recorded_at', 'r.recorded_at DESC,r.id', [
                    'height_cm' => self::number('قد (سانتی‌متر)', 1, 350, 1, true),
                    'weight_kg' => self::number('وزن (کیلوگرم)', 0.1, 999.9, 1, true),
                    'body_fat_percent' => self::number('درصد چربی', 0, 100, 1, true),
                    'waist_cm' => self::number('دور کمر (سانتی‌متر)', 0.1, 999.9, 1, true),
                    'chest_cm' => self::number('دور سینه (سانتی‌متر)', 0.1, 999.9, 1, true),
                    'note' => self::text('یادداشت', 4000, true, 'textarea'),
                ]),
            'goals' => self::record('athletes.progress', 'هدف‌های پیشرفت', 'progress_goals', 'progress_goals r',
                'r.athlete_id=?', ['id' => 'r.id'],
                "CASE r.metric WHEN 'weight' THEN 'هدف وزن' WHEN 'waist' THEN 'هدف دور کمر'
                    WHEN 'chest' THEN 'هدف دور سینه' ELSE CONCAT('عملکرد · ',COALESCE(r.exercise_name,'')) END",
                'r.started_on', 'r.created_at DESC,r.id', [
                    'target' => self::number('مقدار هدف', 0.01, 2000, 2),
                    'due_on' => self::field('مهلت', 'date', true),
                ], extra: ['metric' => 'r.metric']),
            'workout-plans' => self::record('athletes.training', 'برنامه‌های تمرینی', 'workout_assignments', 'workout_assignments r',
                'r.athlete_id=? AND r.is_template=0', ['id' => 'r.id'], 'r.title', 'r.assigned_at', 'r.assigned_at DESC,r.id',
                $workoutFields, extra: ['builder_mode' => 'r.builder_mode', 'plan_status' => 'r.status']),
            'workout-sessions' => self::record('athletes.training', 'جلسه‌های برنامه', 'workout_plan_days',
                'workout_plan_days r JOIN workout_assignments w ON w.id=r.assignment_id', 'w.athlete_id=? AND w.is_template=0',
                ['id' => 'r.id'], "COALESCE(r.day_name,'جلسهٔ بدون عنوان')", 'w.title',
                'w.assigned_at DESC,r.week_number,r.day_number,r.sort_order,r.id', [
                    'day_name' => self::text('عنوان جلسه', 100, true),
                    'week_number' => self::number('شمارهٔ هفته', 1, 520),
                    'day_number' => self::number('شمارهٔ جلسه', 1, 999),
                ], extra: ['assignment_id' => 'w.id'] + ($hasPeriods ? ['schedule_mode' => 'w.schedule_mode'] : [])),
            'workout-exercises' => self::record('athletes.training', 'حرکت‌های برنامه', 'workout_plan_exercises',
                'workout_plan_exercises r JOIN workout_plan_days d ON d.id=r.day_id
                 JOIN workout_assignments w ON w.id=d.assignment_id JOIN exercises e ON e.id=r.exercise_id',
                'w.athlete_id=? AND w.is_template=0', ['id' => 'r.id'], 'e.name',
                "CONCAT_WS(' · ',w.title,COALESCE(d.day_name,CONCAT('جلسه ',d.day_number)))",
                'w.assigned_at DESC,d.week_number,d.day_number,r.sort_order,r.id', [
                    'sets' => self::number('تعداد ست', 1, 100, 0, true),
                    'reps' => self::text('تکرار', 50, true),
                    'weight_kg' => self::number('وزنه (کیلوگرم)', 0, 2000, 2, true),
                    'rest_seconds' => self::number('استراحت (ثانیه)', 0, 3600, 0, true),
                    'note' => self::text('یادداشت', 500, true, 'textarea'),
                ]),
            'workout-completions' => self::record('athletes.training', 'جلسه‌های انجام‌شده', 'workout_day_logs',
                'workout_day_logs r JOIN workout_assignments w ON w.id=r.assignment_id
                 LEFT JOIN workout_plan_days d ON d.assignment_id=w.id AND r.day_key=CONCAT(\'day:\',d.id)',
                'r.athlete_id=? AND w.athlete_id=r.athlete_id', ['id' => 'r.id'],
                "COALESCE(d.day_name, IF(d.id IS NOT NULL, CONCAT('جلسه ',d.day_number),r.day_key))",
                "CONCAT_WS(' · ',w.title,r.completed_on)", 'r.completed_on DESC,r.id', [
                    'completed_on' => self::field('تاریخ انجام', 'date'),
                ], extra: ['assignment_id' => 'w.id', 'day_key' => 'r.day_key']),
            'exercise-results' => self::record('athletes.training', 'ست‌ها و سوابق حرکت', 'exercise_logs',
                'exercise_logs r JOIN workout_assignments w ON w.id=r.assignment_id', 'r.athlete_id=? AND w.athlete_id=r.athlete_id',
                ['assignment_id' => 'r.assignment_id', 'performed_on' => 'r.performed_on', 'slot_key' => 'r.slot_key'],
                'r.exercise_name', "CONCAT_WS(' · ',w.title,r.performed_on)",
                'r.performed_on DESC,r.assignment_id,r.slot_key', ['actual_sets' => self::field('ست‌های واقعی', 'sets')], fixed: ['athlete_id']),
            'exercise-links' => self::record('athletes.training', 'اتصال حرکت به کتابخانه', 'exercise_history_links',
                'exercise_history_links r JOIN exercises e ON e.id=r.exercise_id', 'r.athlete_id=?',
                ['legacy_key' => 'r.legacy_key'], 'e.name', 'r.legacy_key', 'e.name,r.legacy_key',
                ['exercise_id' => self::field('حرکت معادل', 'exercise')], fixed: ['athlete_id']),
            'meal-results' => self::record('athletes.nutrition', 'ثبت وعده‌های غذایی', 'nutrition_meal_logs',
                'nutrition_meal_logs r JOIN nutrition_assignments n ON n.id=r.assignment_id', 'n.athlete_id=?',
                ['assignment_id' => 'r.assignment_id', 'meal_key' => 'r.meal_key', 'logged_on' => 'r.logged_on'],
                Database::hasColumn('nutrition_meal_logs', 'meal_name') ? "COALESCE(r.meal_name,'وعدهٔ غذایی')" : "'وعدهٔ غذایی'",
                "CONCAT_WS(' · ',n.title,r.logged_on)", 'r.logged_on DESC,r.assignment_id,r.meal_key', [
                    'result' => self::choice('نتیجهٔ ثبت', ['followed' => 'طبق برنامه', 'changed' => 'با تغییر', 'skipped' => 'انجام نشد']),
                    'note' => self::text('یادداشت', 500, false, 'textarea', true),
                ]),
            'meal-reminders' => self::record('athletes.nutrition', 'یادآور وعده‌ها', 'nutrition_meal_reminders',
                'nutrition_meal_reminders r JOIN nutrition_assignments n ON n.id=r.assignment_id
                 LEFT JOIN nutrition_plan_meals m ON m.assignment_id=n.id AND m.id=r.meal_key',
                "n.athlete_id=? AND n.status='active'", ['assignment_id' => 'r.assignment_id', 'meal_key' => 'r.meal_key'],
                "COALESCE(m.meal_name,'وعدهٔ غذایی')", 'n.title', 'n.assigned_at DESC,r.meal_key',
                ['remind_at' => self::field('ساعت تهران', 'time', true)], defaults: ['remind_at' => null]),
            'checkin-answers' => self::record('athletes.followups', 'پاسخ‌های چک‌این', 'weekly_checkin_answers',
                'weekly_checkin_answers r JOIN trainer_athletes rel ON rel.id=r.relation_id JOIN profiles t ON t.id=rel.trainer_id',
                'rel.athlete_id=?', ['relation_id' => 'r.relation_id', 'week_start' => 'r.week_start'], $trainer, 'r.week_start',
                'r.week_start DESC,r.relation_id', [
                    'effort' => self::choice('فشار تمرین', ['light' => 'سبک', 'balanced' => 'متعادل', 'hard' => 'سنگین']),
                    'note' => self::text('گزارش کوتاه ورزشکار', 1000, false, 'textarea', true),
                ]),
            'checkin-settings' => self::record('athletes.followups', 'زمان‌بندی چک‌این', 'weekly_checkin_settings',
                'trainer_athletes rel JOIN profiles t ON t.id=rel.trainer_id LEFT JOIN weekly_checkin_settings r ON r.relation_id=rel.id',
                "rel.athlete_id=? AND rel.status='active'", ['relation_id' => 'rel.id'], $trainer, 'NULL', 'title,rel.id', [
                    'enabled' => self::field('یادآور فعال', 'bool'),
                    'send_day' => self::choice('روز ارسال', $weekdays),
                    'send_time' => self::field('ساعت تهران', 'time'),
                ], defaults: ['enabled' => false, 'send_day' => 0, 'send_time' => '00:00'],
                needs: [['weekly_checkin_settings','send_time'], ['weekly_checkin_settings','send_day']]),
            'assessment-reminders' => self::record('athletes.followups', 'یادآور اندازه‌گیری', 'assessment_reminders',
                'trainer_athletes rel JOIN profiles t ON t.id=rel.trainer_id LEFT JOIN assessment_reminders r
                 ON r.trainer_id=rel.trainer_id AND r.athlete_id=rel.athlete_id', "rel.athlete_id=? AND rel.status='active'",
                ['trainer_id' => 'rel.trainer_id'], $trainer, 'NULL', 'title,rel.trainer_id', [
                    'is_active' => self::field('یادآور فعال', 'bool'),
                    'interval_weeks' => self::number('فاصلهٔ یادآوری (هفته)', 1, 52),
                ], fixed: ['athlete_id'], defaults: ['is_active' => false, 'interval_weeks' => 4]),
            'workout-reminder' => self::record('athletes.followups', 'یادآور تمرین', 'workout_reminders',
                'profiles p LEFT JOIN workout_reminders r ON r.athlete_id=p.id', "p.id=? AND p.account_type='athlete'",
                ['athlete_id' => 'p.id'], "'یادآور تمرین ورزشکار'", 'NULL', 'p.id', [
                    'remind_at' => self::field('ساعت تهران', 'time', true), 'manual_days' => self::field('روزهای دستی', 'weekdays'),
                ], defaults: ['remind_at' => null, 'manual_days' => []]),
        ];
    }

    private static function name(string $alias): string
    {
        return "COALESCE(NULLIF(TRIM(CONCAT_WS(' ',{$alias}.first_name,{$alias}.last_name)),''),'بدون نام')";
    }

    private static function field(string $label, string $type, bool $nullable = false): array
    {
        return compact('label', 'type', 'nullable');
    }

    private static function text(string $label, int $maxLength, bool $nullable = false, string $type = 'text', bool $empty = false): array
    {
        return self::field($label, $type, $nullable) + compact('maxLength', 'empty');
    }

    private static function number(string $label, float $min, float $max, int $precision = 0, bool $nullable = false): array
    {
        return self::field($label, 'number', $nullable) + compact('min', 'max', 'precision');
    }

    private static function choice(string $label, array $choices): array
    {
        return self::field($label, 'choice') + [
            'options' => array_map(static fn ($value, $name) => ['value' => (string) $value, 'label' => $name], array_keys($choices), array_values($choices)),
        ];
    }

    private static function record(string $permission, string $label, string $table, string $source, string $owner,
        array $keys, string $title, string $detail, string $order, array $fields, array $fixed = [], ?array $defaults = null,
        array $extra = [], array $needs = [], ?string $subject = null): array
    {
        return compact('permission', 'label', 'table', 'source', 'owner', 'keys', 'title', 'detail', 'order', 'fields',
            'fixed', 'defaults', 'extra', 'needs', 'subject');
    }
}
