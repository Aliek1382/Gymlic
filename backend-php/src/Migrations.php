<?php
declare(strict_types=1);

namespace Gymlic;

use PDO;
use PDOException;
use Throwable;

/**
 * The database changes the admin runs from /admin/database instead of
 * pasting them into phpMyAdmin. Each one is a reviewed file in schema/
 * (shipped with the backend), never SQL typed into the panel, plus a check
 * that says whether its change is already in the database — so a change the
 * owner ran by hand before this existed shows as done and is never run again.
 *
 * Adding a schema change = a new schema/*-update.sql file + an entry at the
 * end of LIST. The PR still carries the SQL, for phpMyAdmin as a fallback.
 */
final class Migrations
{
    /**
     * check: every condition must hold for the change to count as applied.
     *   ['table', name] | ['column', table, column] | ['scale', table, column, decimals]
     *   | ['preset', table, name_en] (a shared-library row with that English name exists)
     *   | ['described', table, name_en] (that row has a non-empty description)
     *   | ['row', table, id] (a row with that id exists)
     *
     * @var list<array{id: string, file: string, title: string, check: list<array>}>
     */
    public const LIST = [
        [
            'id' => 'progress-photos',
            'file' => 'progress-photos-update.sql',
            'title' => 'عکس‌های پیشرفت ورزشکار',
            'check' => [['table', 'progress_photos']],
        ],
        [
            'id'    => 'notification-channels',
            'file'  => 'notification-channels-update.sql',
            'title' => 'ارسال اعلان‌ها با پیامک و ایمیل',
            'check' => [['column', 'profiles', 'notify_sms'], ['table', 'notification_deliveries']],
        ],
        [
            'id'    => 'chat-media-archive',
            'file'  => 'chat-media-archive-update.sql',
            'title' => 'پیوست در پیام‌ها و بایگانی گفتگو',
            'check' => [['column', 'messages', 'media_url'], ['table', 'conversation_archives']],
        ],
        [
            'id'    => 'trainer-payment-method',
            'file'  => 'trainer-payment-method-update.sql',
            'title' => 'روش پرداخت در درآمد مربی',
            'check' => [['column', 'trainer_payments', 'payment_method']],
        ],
        [
            'id'    => 'trainer-profiles',
            'file'  => 'trainer-profiles-update.sql',
            'title' => 'رزومهٔ مربی',
            'check' => [['table', 'trainer_profiles']],
        ],
        [
            'id'    => 'notes',
            'file'  => 'notes-update.sql',
            'title' => 'یادداشت‌های مربی',
            'check' => [['table', 'notes']],
        ],
        [
            'id'    => 'supplements',
            'file'  => 'supplements-update.sql',
            'title' => 'مکمل‌ها',
            'check' => [['table', 'supplements'], ['table', 'supplement_plan_items']],
        ],
        [
            'id'    => 'questionnaires',
            'file'  => 'questionnaires-update.sql',
            'title' => 'پرسشنامه‌ها',
            'check' => [['table', 'questionnaires'], ['table', 'questionnaire_answers']],
        ],
        [
            'id'    => 'techniques',
            'file'  => 'techniques-update.sql',
            'title' => 'تکنیک‌های تمرینی',
            'check' => [['table', 'techniques'], ['column', 'workout_plan_exercises', 'technique_id']],
        ],
        [
            'id'    => 'foods-macros',
            'file'  => 'foods-macros-update.sql',
            'title' => 'ارزش غذایی دقیق غذاها',
            'check' => [['scale', 'foods', 'calories_per_unit', 4]],
        ],
        [
            'id'    => 'assessment-reminders',
            'file'  => 'assessment-reminders-update.sql',
            'title' => 'یادآور ارزیابی دوره‌ای',
            'check' => [['table', 'assessment_reminders']],
        ],
        [
            'id'    => 'points',
            'file'  => 'points-update.sql',
            'title' => 'امتیاز مربیان',
            'check' => [['table', 'point_rules'], ['table', 'coach_point_logs']],
        ],
        [
            'id'    => 'app-settings',
            'file'  => 'app-settings-update.sql',
            'title' => 'تنظیمات سایت از پنل مدیریت (فاز ۱)',
            'check' => [['table', 'app_settings']],
        ],
        [
            'id'    => 'library-hidden',
            'file'  => 'library-hidden-update.sql',
            'title' => 'پنهان‌کردن موارد کتابخانه (فاز ۲)',
            'check' => [
                ['column', 'exercises', 'is_hidden'],
                ['column', 'foods', 'is_hidden'],
                ['column', 'supplements', 'is_hidden'],
            ],
        ],
        [
            'id'    => 'security',
            'file'  => 'security-update.sql',
            'title' => 'نقش‌های مدیریتی، قفل ورود و ورود دومرحله‌ای (فاز ۵)',
            'check' => [
                ['table', 'admin_roles'],
                ['column', 'profiles', 'admin_role_id'],
                ['table', 'login_attempts'],
                ['table', 'login_challenges'],
            ],
        ],
        [
            'id'    => 'finance',
            'file'  => 'finance-update.sql',
            'title' => 'کد تخفیف اشتراک (فاز ۶)',
            'check' => [
                ['table', 'discount_codes'],
                ['column', 'payment_requests', 'discount_code_id'],
                ['column', 'payment_requests', 'list_price_toman'],
                ['column', 'payment_requests', 'discount_toman'],
            ],
        ],
        [
            'id'    => 'payment-receipts',
            'file'  => 'payment-receipts-update.sql',
            'title' => 'رسید پرداخت: کد پیگیری، چهار رقم کارت و تصویر رسید',
            'check' => [
                ['column', 'payment_requests', 'tracking_code'],
                ['column', 'payment_requests', 'card_last4'],
                ['column', 'payment_requests', 'receipt_path'],
            ],
        ],
        [
            'id'    => 'invoice-claims',
            'file'  => 'invoice-claims-update.sql',
            'title' => 'پرداخت کارت‌به‌کارت ورزشکار به مربی: کارت مربی و ثبت «پرداخت کردم»',
            'check' => [['table', 'trainer_payment_info'], ['table', 'invoice_payment_claims']],
        ],
        [
            'id'    => 'trainer-billing',
            'file'  => 'trainer-billing-update.sql',
            'title' => 'اشتراک و پرداخت کارت‌به‌کارت مربی به پلتفرم',
            'check' => [['table', 'trainer_plans'], ['table', 'trainer_subscriptions'], ['table', 'trainer_payment_requests']],
        ],
        [
            'id'    => 'trainer-billing-extras',
            'file'  => 'trainer-billing-extras-update.sql',
            'title' => 'کد تخفیف و یادآور پایان اشتراک مربی',
            'check' => [
                ['table', 'trainer_discount_codes'],
                ['column', 'trainer_payment_requests', 'discount_code_id'],
                ['column', 'trainer_subscriptions', 'reminder_stage'],
            ],
        ],
        [
            'id'    => 'member-payments',
            'file'  => 'member-payments-update.sql',
            'title' => 'پرداخت کارت‌به‌کارت ورزشکار به باشگاه (شهریهٔ عضویت)',
            'check' => [['table', 'club_payment_info'], ['table', 'membership_payment_requests']],
        ],
        [
            'id'    => 'member-discounts',
            'file'  => 'member-discounts-update.sql',
            'title' => 'کد تخفیف برای طرح‌های عضویت باشگاه و فاکتورهای مربی',
            'check' => [
                ['table', 'club_discount_codes'],
                ['table', 'athlete_discount_codes'],
                ['column', 'membership_payment_requests', 'discount_code_id'],
                ['column', 'invoice_payment_claims', 'discount_code_id'],
            ],
        ],
        [
            'id'    => 'payment-checks',
            'file'  => 'payment-checks-update.sql',
            'title' => 'مبلغ واریزی اعلام‌شده و یادآور پرداخت‌های بی‌پاسخ',
            'check' => [
                ['column', 'trainer_payment_requests', 'paid_amount_toman'],
                ['column', 'invoice_payment_claims', 'paid_amount_toman'],
                ['column', 'membership_payment_requests', 'paid_amount_toman'],
                ['column', 'payment_requests', 'reminded_at'],
            ],
        ],
        [
            'id'    => 'communication',
            'file'  => 'communication-update.sql',
            'title' => 'اعلان همگانی، تیکت پشتیبانی و صفحه‌های متنی (فاز ۷)',
            'check' => [
                ['table', 'broadcasts'],
                ['table', 'support_tickets'],
                ['column', 'support_messages', 'seq'],
                ['table', 'site_pages'],
                ['column', 'profiles', 'last_seen_at'],
            ],
        ],
        [
            'id'    => 'content',
            'file'  => 'content-update.sql',
            'title' => 'محتوای آماده برای مربی‌ها و عکس و ویدیوی حرکات (فاز ۸)',
            'check' => [
                ['column', 'workout_assignments', 'is_public'],
                ['column', 'nutrition_assignments', 'is_public'],
                ['column', 'techniques', 'is_public'],
                ['column', 'questionnaires', 'is_public'],
                ['column', 'exercises', 'image_url'],
                ['column', 'exercises', 'video_url'],
            ],
        ],
        [
            'id'    => 'library-extra',
            'file'  => 'library-extra-update.sql',
            'title' => '۵۰ حرکت، ۵۰ غذا و ۲۰ مکمل جدید در بانک عمومی',
            'check' => [
                ['preset', 'exercises', 'Decline Barbell Bench Press'],
                ['preset', 'exercises', 'Power Clean'],
                ['preset', 'foods', 'Cooked Lean Ground Beef'],
                ['preset', 'foods', 'Air-Popped Popcorn'],
                ['preset', 'supplements', 'Whey Isolate'],
                ['preset', 'supplements', 'Rhodiola Rosea'],
            ],
        ],
        [
            'id'    => 'library-descriptions',
            'file'  => 'library-descriptions-update.sql',
            'title' => 'توضیح برای حرکات و غذاهای آمادهٔ قبلی',
            'check' => [
                ['described', 'exercises', 'Barbell Bench Press'],
                ['described', 'exercises', 'Elliptical Trainer'],
                ['described', 'foods', 'Chicken Breast'],
                ['described', 'foods', 'Fresh Fruit Juice'],
            ],
        ],
        [
            'id'    => 'analytics',
            'file'  => 'analytics-update.sql',
            'title' => 'آمار رشد و نمایش پنل کاربر برای پشتیبانی (فاز ۹)',
            'check' => [
                ['table', 'daily_active'],
                ['column', 'sessions', 'impersonated_by'],
                ['column', 'sessions', 'read_only'],
            ],
        ],
        [
            'id'    => 'operations',
            'file'  => 'operations-update.sql',
            'title' => 'لاگ خطاها، سطل زباله و تأیید مدارک مربی (فاز ۱۰)',
            'check' => [
                ['table', 'error_logs'],
                ['table', 'trash'],
                ['column', 'trainer_profiles', 'verification_status'],
                ['column', 'trainer_profiles', 'verified_by'],
            ],
        ],
        [
            'id'    => 'tiers',
            'file'  => 'tiers-update.sql',
            'title' => 'سطح پلن‌ها: رایگان، نقره‌ای، طلایی و الماسی (فاز ۱۰؛ بعد از «اشتراک مربی»)',
            'check' => [
                ['column', 'plans', 'tier'],
                ['column', 'subscriptions', 'tier'],
                ['column', 'trainer_plans', 'tier'],
                ['column', 'trainer_subscriptions', 'tier'],
            ],
        ],
        [
            'id'    => 'plan-limits',
            'file'  => 'plan-limits-update.sql',
            'title' => 'پلن‌ها و محدودیت مربی و باشگاه (پلن رایگان، مهلت پس از انقضا، سقف مربی)',
            'check' => [
                ['column', 'plans', 'max_trainers'],
                ['column', 'trainer_plans', 'is_free'],
                ['column', 'subscriptions', 'override_on'],
                ['column', 'trainer_subscriptions', 'downgrade_applied_at'],
                ['column', 'trainer_athletes', 'suspended_by_plan'],
                ['row', 'trainer_plans', '7a000000-0000-4000-8000-000000000001'],
                ['row', 'plans', '7c000000-0000-4000-8000-000000000004'],
            ],
        ],
        [
            'id'    => 'membership-level',
            'file'  => 'membership-level-update.sql',
            'title' => 'نام تازهٔ ستون سطح عضویت ورزشکار در باشگاه (membership_level)',
            'check' => [['column', 'memberships', 'membership_level'], ['column', 'invitations', 'membership_level']],
        ],
        [
            'id'    => 'trainer-print-branding',
            'file'  => 'trainer-print-branding-update.sql',
            'title' => 'لوگو و واترمارک مربی روی برنامه‌ی چاپی',
            'check' => [['column', 'trainer_profiles', 'print_logo_url'], ['column', 'trainer_profiles', 'print_watermark']],
        ],
        [
            'id'    => 'trainer-discount-owner',
            'file'  => 'trainer-discount-owner-update.sql',
            'title' => 'کد تخفیف اختصاصی یک مربی (هدیه‌ی تولد)',
            'check' => [['column', 'trainer_discount_codes', 'for_trainer_id']],
        ],
        [
            'id'    => 'account-access',
            'file'  => 'account-access-update.sql',
            'title' => 'دسترسی اختصاصی هر مربی و باشگاه: سطح، بخش‌ها و سقف‌ها مستقل از پلن',
            'check' => [['table', 'trainer_access'], ['table', 'club_access']],
        ],
        [
            'id'    => 'club-free-plan',
            'file'  => 'club-free-plan-update.sql',
            'title' => 'پلن رایگان باشگاه و ثبت‌نام باشگاه بدون تأیید ادمین',
            'check' => [['column', 'plans', 'is_free'], ['row', 'plans', '7c000000-0000-4000-8000-000000000001']],
        ],
        [
            'id'    => 'plan-upgrade',
            'file'  => 'plan-upgrade-update.sql',
            'title' => 'ارتقای پلن با پرداخت تفاوت قیمت',
            'check' => [
                ['column', 'payment_requests', 'purchase_kind'], ['column', 'payment_requests', 'from_price_toman'],
                ['column', 'trainer_payment_requests', 'purchase_kind'], ['column', 'trainer_payment_requests', 'from_price_toman'],
            ],
        ],
        [
            'id' => 'exercise-logs',
            'file' => 'exercise-logs-update.sql',
            'title' => 'ثبت ست‌ها و اجرای حرکات ورزشکار',
            'check' => [['table', 'exercise_logs']],
        ],
        [
            'id' => 'weekly-checkins', 'file' => 'weekly-checkins-update.sql',
            'title' => 'چک‌این هفتگی ورزشکاران',
            'check' => [['table', 'weekly_checkin_settings'], ['table', 'weekly_checkin_answers']],
        ],
        [
            'id' => 'nutrition-tracking', 'file' => 'nutrition-tracking-update.sql',
            'title' => 'ثبت وعده‌ها و یادآوری تغذیه',
            'check' => [['table', 'nutrition_meal_logs'], ['table', 'nutrition_meal_reminders']],
        ],
        [
            'id' => 'workout-reminders', 'file' => 'workout-reminders-update.sql',
            'title' => 'یادآور برنامهٔ تمرینی',
            'check' => [['table', 'workout_reminders']],
        ],
        [
            'id' => 'progress-goals', 'file' => 'progress-goals-update.sql',
            'title' => 'هدف‌گذاری پیشرفت ورزشکار',
            'check' => [['table', 'progress_goals']],
        ],
        [
            'id' => 'learning-hub', 'file' => 'learning-hub-update.sql',
            'title' => 'آموزش و نکته',
            'check' => [['table', 'learning_articles'], ['table', 'learning_assets']],
        ],
        [
            'id' => 'weekly-checkin-schedule', 'file' => 'weekly-checkin-schedule-update.sql',
            'title' => 'زمان‌بندی چک‌این هفتگی',
            'check' => [['column', 'weekly_checkin_settings', 'send_day'], ['column', 'weekly_checkin_settings', 'send_time']],
        ],
        [
            'id' => 'nutrition-meal-history', 'file' => 'nutrition-meal-history-update.sql',
            'title' => 'حفظ نام وعده در سابقهٔ تغذیه',
            'check' => [['column', 'nutrition_meal_logs', 'meal_name']],
        ],
        [
            'id' => 'exercise-history-links', 'file' => 'exercise-history-links-update.sql',
            'title' => 'اتصال سابقهٔ حرکات تمرینی',
            'check' => [['table', 'exercise_history_links']],
        ],
        [
            'id' => 'exercise-guides-first-20',
            'file' => 'exercise-guides-first-20-update.sql',
            'title' => 'تصاویر آموزشی ۲۰ حرکت پایه',
            'check' => [['setting', 'migration.exercise-guides-first-20']],
        ],
        [
            'id' => 'exercise-guides-next-30',
            'file' => 'exercise-guides-next-30-update.sql',
            'title' => 'تصاویر آموزشی ۳۰ حرکت تکمیلی',
            'check' => [['setting', 'migration.exercise-guides-next-30']],
        ],
        [
            'id' => 'coach-exercise-media',
            'file' => 'coach-exercise-media-update.sql',
            'title' => 'عکس و ویدئوی اختصاصی مربی برای حرکات',
            'check' => [['table', 'coach_exercise_media']],
        ],
        [
            'id' => 'exercise-video-pilot',
            'file' => 'exercise-video-pilot-update.sql',
            'title' => 'کلیپ‌های آموزشی آزمایشی ۱۰ حرکت',
            'check' => [['setting', 'migration.exercise-video-pilot']],
        ],
        [
            'id' => 'exercise-guides-complete',
            'file' => 'exercise-guides-complete-update.sql',
            'title' => 'تصاویر آموزشی ۵۰ حرکت باقی‌مانده',
            'check' => [['setting', 'migration.exercise-guides-complete']],
        ],
        [
            'id' => 'workout-plan-periods', 'file' => 'workout-plan-periods-update.sql',
            'title' => 'زمان‌بندی برنامهٔ تمرینی هفتگی و چهار‌هفته‌ای',
            'check' => [
                ['column', 'workout_assignments', 'schedule_mode'],
                ['column', 'workout_assignments', 'starts_on'],
                ['column', 'workout_assignments', 'release_mode'],
            ],
        ],
        [
            'id' => 'club-registration-profile', 'file' => 'club-registration-profile-update.sql',
            'title' => 'اطلاعات پروفایل و ثبت‌نام باشگاه',
            'check' => [['column', 'clubs', 'profile_details'], ['column', 'clubs', 'terms_accepted_at']],
        ],
        [
            'id' => 'club-class-attendance', 'file' => 'club-class-attendance-update.sql',
            'title' => 'کلاس‌های باشگاه و حضور و غیاب',
            'check' => [['table', 'club_class_sessions'], ['table', 'club_class_participants'], ['column', 'class_attendance_logs', 'class_session_id']],
        ],
        [
            'id' => 'club-class-booking',
            'file' => 'club-class-booking-update.sql',
            'title' => 'زمان‌بندی و رزرو کلاس‌های باشگاه',
            'check' => [['table', 'club_class_booking_options']],
        ],
        [
            'id' => 'club-expenses',
            'file' => 'club-expenses-update.sql',
            'title' => 'ثبت هزینه‌ها و گزارش گردش مالی باشگاه',
            'check' => [['table', 'club_expenses']],
        ],
        [
            'id' => 'android-push-devices',
            'file' => 'android-push-devices-update.sql',
            'title' => 'اعلان بومی دستگاه‌های اندروید',
            'check' => [['table', 'android_push_devices']],
        ],
    ];

    /**
     * "Already there" errors. Each statement is atomic, so one of these means
     * that statement ran before (by hand, or in a run that later failed) —
     * skipping it is what lets a half-finished run simply be run again.
     * 1050 table exists · 1060 duplicate column · 1061 duplicate key name ·
     * 1062 duplicate row · 1022/1826 duplicate foreign key.
     */
    private const ALREADY_DONE = [1050, 1060, 1061, 1062, 1022, 1826];

    private function __construct()
    {
    }

    /**
     * Every change with its state: 'applied' (its change is in the database)
     * or 'pending'. ran_at/ran_by say whether it was run from this panel.
     *
     * @return list<array<string, mixed>>
     */
    public static function status(): array
    {
        $pdo = Database::connection();
        $log = self::log($pdo);

        $out = [];
        foreach (self::LIST as $migration) {
            $applied = self::isApplied($pdo, $migration);
            $ran = $log[$migration['id']] ?? null;
            $out[] = [
                'id'          => $migration['id'],
                'title'       => $migration['title'],
                'file'        => $migration['file'],
                'state'       => $applied ? 'applied' : 'pending',
                'ran_at'      => $ran['applied_at'] ?? null,
                'ran_by_name' => $ran['ran_by_name'] ?? null,
                'file_found'  => is_file(self::path($migration['file'])),
                'statements'  => is_file(self::path($migration['file']))
                    ? count(SqlScript::split((string) file_get_contents(self::path($migration['file']))))
                    : 0,
            ];
        }
        return $out;
    }

    /**
     * Runs one change. Statements that are already in place are skipped;
     * anything else that fails stops the run there and is reported.
     *
     * @return array{ok: bool, executed: int, skipped: int, error: ?string, failed_statement: ?string}
     */
    public static function run(string $id, string $adminId): array
    {
        $migration = self::find($id);
        $pdo = Database::connection();

        // Only what isn't in the database yet. An update file isn't promised
        // to be safe to run twice (an INSERT without a guard would duplicate).
        if (self::isApplied($pdo, $migration)) {
            return self::result(false, 0, 0, 'این به‌روزرسانی قبلاً روی دیتابیس انجام شده است و دوباره اجرا نمی‌شود.');
        }

        // One run at a time, even if the button is pressed in two tabs.
        $lock = self::scalar($pdo, "SELECT GET_LOCK('gymlic_migrations', 0)");
        if ((int) $lock !== 1) {
            return self::result(false, 0, 0, 'یک به‌روزرسانی دیگر همین حالا در حال اجراست. چند ثانیه بعد دوباره امتحان کنید.');
        }

        try {
            $sql = @file_get_contents(self::path($migration['file']));
            if ($sql === false) {
                return self::result(false, 0, 0, "فایل {$migration['file']} روی هاست پیدا نشد. بک‌اند را دوباره آپلود کنید.");
            }

            $executed = 0;
            $skipped = 0;
            foreach (SqlScript::split($sql) as $statement) {
                try {
                    // query(), not exec(): some files end with a SELECT that
                    // checks the result, and an unread result set blocks the
                    // next statement (MySQL error 2014).
                    $stmt = $pdo->query($statement);
                    $stmt->closeCursor();
                    $executed++;
                } catch (PDOException $e) {
                    $code = (int) ($e->errorInfo[1] ?? 0);
                    if (in_array($code, self::ALREADY_DONE, true)) {
                        $skipped++;
                        continue;
                    }
                    return self::result(false, $executed, $skipped, $e->getMessage(), mb_substr($statement, 0, 500));
                }
            }

            if (!self::isApplied($pdo, $migration)) {
                return self::result(
                    false,
                    $executed,
                    $skipped,
                    'دستورها اجرا شدند، ولی تغییر مورد انتظار در دیتابیس دیده نمی‌شود. قبل از هر کار دیگری با پشتیبانی فنی بررسی کنید.'
                );
            }

            self::ensureLogTable($pdo);
            $pdo->prepare(
                'INSERT INTO schema_migrations (id, applied_at, applied_by) VALUES (:id, NOW(), :by)
                 ON DUPLICATE KEY UPDATE applied_at = NOW(), applied_by = VALUES(applied_by)'
            )->execute(['id' => $id, 'by' => $adminId]);

            return self::result(true, $executed, $skipped, null);
        } finally {
            self::scalar($pdo, "SELECT RELEASE_LOCK('gymlic_migrations')");
        }
    }

    private static function scalar(PDO $pdo, string $sql): mixed
    {
        $stmt = $pdo->query($sql);
        $value = $stmt->fetchColumn();
        $stmt->closeCursor();
        return $value;
    }

    public static function exists(string $id): bool
    {
        foreach (self::LIST as $migration) {
            if ($migration['id'] === $id) {
                return true;
            }
        }
        return false;
    }

    private static function find(string $id): array
    {
        foreach (self::LIST as $migration) {
            if ($migration['id'] === $id) {
                return $migration;
            }
        }
        throw new \InvalidArgumentException("Unknown migration: {$id}");
    }

    private static function isApplied(PDO $pdo, array $migration): bool
    {
        foreach ($migration['check'] as $check) {
            $ok = match ($check[0]) {
                'table'  => self::tableExists($pdo, $check[1]),
                'column' => self::columnInfo($pdo, $check[1], $check[2]) !== null,
                'scale'  => (int) (self::columnInfo($pdo, $check[1], $check[2])['NUMERIC_SCALE'] ?? -1) === $check[3],
                'preset' => self::presetExists($pdo, $check[1], $check[2]),
                'described' => self::presetExists($pdo, $check[1], $check[2], true),
                'row'    => self::rowExists($pdo, $check[1], $check[2]),
                'setting' => self::rowExists($pdo, 'app_settings', $check[1], 'setting_key'),
                default  => false,
            };
            if (!$ok) {
                return false;
            }
        }
        return true;
    }

    private static function tableExists(PDO $pdo, string $table): bool
    {
        $stmt = $pdo->prepare(
            'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t'
        );
        $stmt->execute(['t' => $table]);
        return $stmt->fetch() !== false;
    }

    /** $table comes from LIST, never from a request. */
    private static function presetExists(PDO $pdo, string $table, string $nameEn, bool $described = false): bool
    {
        $filled = $described ? " AND description IS NOT NULL AND description <> ''" : '';
        $stmt = $pdo->prepare("SELECT 1 FROM {$table} WHERE name_en = :n AND created_by IS NULL{$filled} LIMIT 1");
        $stmt->execute(['n' => $nameEn]);
        return $stmt->fetch() !== false;
    }

    private static function rowExists(PDO $pdo, string $table, string $id, string $column = "id"): bool
    {
        if (!self::tableExists($pdo, $table)) {
            return false;
        }
        $stmt = $pdo->prepare("SELECT 1 FROM {$table} WHERE {$column} = :id LIMIT 1");
        $stmt->execute(['id' => $id]);
        return $stmt->fetch() !== false;
    }

    private static function columnInfo(PDO $pdo, string $table, string $column): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT NUMERIC_SCALE FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c'
        );
        $stmt->execute(['t' => $table, 'c' => $column]);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }

    /** The panel's own record of runs. Created on the first run, so reading never needs it. */
    private static function ensureLogTable(PDO $pdo): void
    {
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS schema_migrations (
               id         VARCHAR(100) NOT NULL PRIMARY KEY,
               applied_at DATETIME NOT NULL,
               applied_by CHAR(36) NULL
             ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
        );
    }

    /** @return array<string, array{applied_at: string, ran_by_name: ?string}> */
    private static function log(PDO $pdo): array
    {
        try {
            $rows = $pdo->query(
                "SELECT m.id, m.applied_at, CONCAT_WS(' ', p.first_name, p.last_name) AS ran_by_name
                 FROM schema_migrations m
                 LEFT JOIN profiles p ON p.id = m.applied_by"
            )->fetchAll();
        } catch (Throwable $e) {
            return []; // nothing has been run from the panel yet
        }
        $out = [];
        foreach ($rows as $row) {
            $out[$row['id']] = $row;
        }
        return $out;
    }

    private static function path(string $file): string
    {
        return __DIR__ . '/../schema/' . $file;
    }

    private static function result(bool $ok, int $executed, int $skipped, ?string $error, ?string $statement = null): array
    {
        return [
            'ok'               => $ok,
            'executed'         => $executed,
            'skipped'          => $skipped,
            'error'            => $error,
            'failed_statement' => $statement,
        ];
    }
}
