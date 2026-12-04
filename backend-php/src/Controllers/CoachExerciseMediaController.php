<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Limits;
use Gymlic\Response;
use Gymlic\Uuid;

final class CoachExerciseMediaController
{
    private const INPUT_LIMIT = 20 * 1024 * 1024;
    private const VIDEO_LIMIT = 4 * 1024 * 1024;
    private const IMAGE_LIMIT = 1024 * 1024;

    public static function capabilities(): void
    {
        $user = Auth::requireUser();
        Acl::require($user['account_type'] === 'trainer');
        $upload = self::iniBytes('upload_max_filesize');
        $post = self::iniBytes('post_max_size');
        Response::ok(['upload_bytes' => min(
            self::INPUT_LIMIT,
            $upload ?: self::INPUT_LIMIT,
            $post ? max(0, $post - 65536) : self::INPUT_LIMIT
        )]);
    }

    private static function iniBytes(string $key): int
    {
        $value = strtolower(trim((string) ini_get($key)));
        $unit = substr($value, -1);
        return max(0, (int) $value) * match ($unit) {
            'k' => 1024,
            'm' => 1024 * 1024,
            'g' => 1024 * 1024 * 1024,
            default => 1,
        };
    }

    public static function library(array $params, string $method): void
    {
        $user = Auth::requireUser();
        Acl::require($user['account_type'] === 'trainer');
        $stmt = Database::connection()->prepare('SELECT id FROM exercises WHERE id = ? AND created_by = ?');
        $stmt->execute([$params['id'], $user['id']]);
        if (!$stmt->fetchColumn()) {
            self::fail(404, 'not_found', 'حرکت اختصاصی پیدا نشد.');
        }
        if ($method !== 'GET') {
            Limits::requireWritable($user['id'], null);
        }
        self::handle($method, $params['slot'], ['exercise_id' => $params['id']]);
    }

    public static function text(array $params, string $method): void
    {
        $assignment = WorkoutPlanBuilderController::authorizeCoachMedia($params, $method !== 'GET');
        if ($assignment['builder_mode'] !== 'text') {
            self::fail(404, 'not_found', 'برنامهٔ متنی پیدا نشد.');
        }

        if (!isset($params['slot'])) {
            $items = [];
            if (Database::hasTable('coach_exercise_media')) {
                $stmt = Database::connection()->prepare(
                    'SELECT move_name, slot FROM coach_exercise_media WHERE assignment_id = ?'
                );
                $stmt->execute([$assignment['id']]);
                $items = $stmt->fetchAll();
            }
            Response::ok(['items' => $items]);
            return;
        }

        $decoded = base64_decode(strtr($params['move'], '-_', '+/'), true);
        $name = $decoded === false ? '' : trim($decoded);
        if ($name === '' || !preg_match('/^(?:[^\p{C}]|\x{200C}|\x{200D}){1,255}$/u', $name)) {
            self::fail(422, 'invalid_move', 'نام حرکت معتبر نیست.');
        }
        self::handle($method, $params['slot'], ['assignment_id' => $assignment['id'], 'move_name' => $name]);
    }

    public static function plan(array $params, string $method): void
    {
        $exercise = WorkoutPlanBuilderController::authorizeCoachMedia($params, $method !== 'GET');
        self::handle(
            $method,
            $params['slot'],
            ['plan_exercise_id' => $exercise['id']],
            $exercise['library_media_id']
        );
    }

    /** Only IDs of movements owned by the trainer may supply a library fallback. */
    public static function slots(string $column, array $ids): array
    {
        if ($ids === [] || !Database::hasTable('coach_exercise_media')) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $stmt = Database::connection()->prepare("SELECT {$column} AS target_id, slot
            FROM coach_exercise_media WHERE {$column} IN ({$placeholders})");
        $stmt->execute($ids);
        $byId = [];
        foreach ($stmt as $row) {
            $byId[$row['target_id']][] = $row['slot'];
        }
        return $byId;
    }

    private static function handle(string $method, string $slot, array $target, ?string $libraryId = null): void
    {
        if (!in_array($slot, ['image', 'video'], true)) {
            self::fail(404, 'not_found', 'رسانه پیدا نشد.');
        }
        if (!Database::hasTable('coach_exercise_media')) {
            self::fail(503, 'media_unavailable', 'به‌روزرسانی دیتابیس آموزش مربی هنوز اجرا نشده است.');
        }

        $pdo = Database::connection();
        $fields = array_keys($target);
        $where = implode(' AND ', array_map(static fn (string $field): string => "{$field} = ?", $fields));
        $values = [...array_values($target), $slot];

        if ($method === 'GET') {
            $stmt = $pdo->prepare("SELECT mime_type, file_data FROM coach_exercise_media WHERE {$where} AND slot = ?");
            $stmt->execute($values);
            $file = $stmt->fetch();
            if (!$file && $libraryId !== null) {
                $stmt = $pdo->prepare('SELECT mime_type, file_data FROM coach_exercise_media WHERE exercise_id = ? AND slot = ?');
                $stmt->execute([$libraryId, $slot]);
                $file = $stmt->fetch();
            }
            if (!$file) {
                self::fail(404, 'not_found', 'رسانهٔ این حرکت پیدا نشد.');
            }
            header('Content-Type: ' . $file['mime_type']);
            header('Content-Length: ' . strlen($file['file_data']));
            header('Cache-Control: private, no-store');
            header('X-Content-Type-Options: nosniff');
            echo $file['file_data'];
            return;
        }

        if ($method === 'DELETE') {
            $pdo->prepare("DELETE FROM coach_exercise_media WHERE {$where} AND slot = ?")->execute($values);
        } else {
            [$mime, $data] = self::readUpload($slot);
            $columns = implode(', ', $fields);
            $params = implode(', ', array_fill(0, count($fields), '?'));
            $pdo->prepare("INSERT INTO coach_exercise_media (id, {$columns}, slot, mime_type, file_data)
                VALUES (?, {$params}, ?, ?, ?)
                ON DUPLICATE KEY UPDATE mime_type = VALUES(mime_type), file_data = VALUES(file_data)")
                ->execute([Uuid::v4(), ...$values, $mime, $data]);
        }
        Response::ok(['ok' => true]);
    }

    private static function readUpload(string $slot): array
    {
        $file = $_FILES['file'] ?? null;
        if (!$file || in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $file['size'] > self::INPUT_LIMIT) {
            self::fail(413, 'file_too_large', 'حجم فایل از سقف ۲۰ مگابایت یا سقف آپلود هاست بیشتر است.');
        }
        if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
            self::fail(400, 'upload_failed', 'ارسال فایل کامل نشد.');
        }
        $path = $file['tmp_name'];
        if ($slot === 'image') {
            return ['image/jpeg', self::compressImage($path)];
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);
        if (!in_array($mime, ['video/mp4', 'video/webm'], true)) {
            self::fail(422, 'invalid_video', 'ویدئو باید MP4 یا WebM باشد.');
        }
        if ($file['size'] > self::VIDEO_LIMIT) {
            self::fail(413, 'video_not_compressed', 'نسخهٔ فشردهٔ ویدئو باید حداکثر ۴ مگابایت باشد.');
        }
        return [$mime, file_get_contents($path)];
    }

    private static function compressImage(string $path): string
    {
        if (!function_exists('imagecreatefromstring')) {
            self::fail(503, 'gd_missing', 'پردازش تصویر در هاست فعال نیست.');
        }
        $info = @getimagesize($path);
        if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)
            || $info[0] * $info[1] > 24000000) {
            self::fail(422, 'invalid_image', 'تصویر باید JPEG، PNG یا WebP و حداکثر ۲۴ مگاپیکسل باشد.');
        }
        $image = @imagecreatefromstring((string) file_get_contents($path));
        if (!$image) {
            self::fail(422, 'invalid_image', 'خواندن تصویر ممکن نیست.');
        }
        $scale = min(1, 1600 / max($info[0], $info[1]));
        $width = max(1, (int) round($info[0] * $scale));
        $height = max(1, (int) round($info[1] * $scale));
        $output = imagecreatetruecolor($width, $height);
        imagefill($output, 0, 0, imagecolorallocate($output, 255, 255, 255));
        imagecopyresampled($output, $image, 0, 0, 0, 0, $width, $height, $info[0], $info[1]);
        foreach ([85, 72, 60, 46, 32, 22] as $quality) {
            ob_start();
            $ok = imagejpeg($output, null, $quality);
            $data = (string) ob_get_clean();
            if ($ok && strlen($data) <= self::IMAGE_LIMIT) {
                return $data;
            }
        }
        self::fail(422, 'image_processing_failed', 'فشرده‌سازی تصویر ممکن نشد.');
    }

    private static function fail(int $status, string $code, string $message): never
    {
        Response::error($status, $code, $message);
        exit;
    }
}
