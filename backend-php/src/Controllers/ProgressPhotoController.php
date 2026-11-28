<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;

final class ProgressPhotoController
{
    private static function authorize(array $params, bool $write = false): string
    {
        $user = Auth::requireUser();
        $id = $params['id'];
        Acl::require($user['id'] === $id || (!$write && Acl::isTrainerOf($user['id'], $id)));
        return $id;
    }

    private static function kind(array $params): string
    {
        $kind = $params['kind'];
        if (!in_array($kind, ['before', 'after'], true)) {
            Response::error(404, 'not_found', 'تصویر پیدا نشد.');
            exit;
        }
        return $kind;
    }

    public static function list(array $params): void
    {
        $id = self::authorize($params);
        self::listFor($id);
    }

    public static function adminList(array $params): void
    {
        Auth::requirePlatformAdmin();
        self::listFor($params['id']);
    }

    private static function listFor(string $id): void
    {
        $stmt = Database::connection()->prepare('SELECT photo_kind, updated_at, OCTET_LENGTH(image_data) AS size_bytes FROM progress_photos WHERE athlete_id = ?');
        $stmt->execute([$id]);
        Response::ok(['items' => $stmt->fetchAll()]);
    }

    public static function show(array $params): void
    {
        $id = self::authorize($params);
        self::showFor($id, self::kind($params));
    }

    public static function adminShow(array $params): void
    {
        Auth::requirePlatformAdmin();
        self::showFor($params['id'], self::kind($params));
    }

    private static function showFor(string $id, string $kind): void
    {
        $stmt = Database::connection()->prepare('SELECT image_data FROM progress_photos WHERE athlete_id = ? AND photo_kind = ?');
        $stmt->execute([$id, $kind]);
        $data = $stmt->fetchColumn();
        if ($data === false) {
            Response::error(404, 'not_found', 'تصویر پیدا نشد.');
            return;
        }
        header('Content-Type: image/jpeg');
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');
        echo $data;
    }

    public static function upload(array $params): void
    {
        $id = self::authorize($params, true);
        $kind = self::kind($params);
        $file = $_FILES['file'] ?? null;
        if (!$file || in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $file['size'] > 4 * 1024 * 1024) {
            Response::error(413, 'file_too_large', 'حجم عکس باید حداکثر ۴ مگابایت باشد.');
            return;
        }
        if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
            Response::error(400, 'upload_failed', 'آپلود عکس انجام نشد.');
            return;
        }
        if (!function_exists('imagecreatefromstring')) {
            Response::error(500, 'gd_missing', 'پردازش تصویر در سرور فعال نیست.');
            return;
        }
        $info = @getimagesize($file['tmp_name']);
        if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)
            || $info[0] * $info[1] > 24000000) {
            Response::error(400, 'invalid_image', 'عکس باید JPEG، PNG یا WebP و حداکثر ۲۴ مگاپیکسل باشد.');
            return;
        }
        $image = @imagecreatefromstring((string) file_get_contents($file['tmp_name']));
        if (!$image) {
            Response::error(400, 'invalid_image', 'خواندن تصویر ممکن نیست.');
            return;
        }
        $scale = min(1, 1600 / max($info[0], $info[1]));
        $width = max(1, (int) round($info[0] * $scale));
        $height = max(1, (int) round($info[1] * $scale));
        $output = imagecreatetruecolor($width, $height);
        imagefill($output, 0, 0, imagecolorallocate($output, 255, 255, 255));
        imagecopyresampled($output, $image, 0, 0, 0, 0, $width, $height, $info[0], $info[1]);
        imagedestroy($image);
        $bytes = false;
        for ($quality = 70; $quality >= 20; $quality -= 10) {
            ob_start();
            $ok = imagejpeg($output, null, $quality);
            $encoded = ob_get_clean();
            if (!$ok || $encoded === false) {
                break;
            }
            if (strlen($encoded) <= 1024 * 1024) {
                $bytes = $encoded;
                break;
            }
        }
        imagedestroy($output);
        if ($bytes === false) {
            Response::error(422, 'image_processing_failed', 'فشرده‌سازی عکس تا حجم مجاز ممکن نشد. عکس دیگری انتخاب کنید.');
            return;
        }
        $stmt = Database::connection()->prepare(
            'INSERT INTO progress_photos (athlete_id, photo_kind, image_data) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE image_data = VALUES(image_data), updated_at = CURRENT_TIMESTAMP(6)'
        );
        $stmt->execute([$id, $kind, $bytes]);
        Response::ok(['ok' => true]);
    }

    public static function adminDelete(array $params): void
    {
        Auth::requirePlatformAdmin();
        $stmt = Database::connection()->prepare('DELETE FROM progress_photos WHERE athlete_id = ? AND photo_kind = ?');
        $stmt->execute([$params['id'], self::kind($params)]);
        Response::ok(['ok' => true]);
    }

    public static function adminCompress(array $params): void
    {
        Auth::requirePlatformAdmin();
        $kind = self::kind($params);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT image_data, updated_at FROM progress_photos WHERE athlete_id = ? AND photo_kind = ?');
        $stmt->execute([$params['id'], $kind]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error(404, 'not_found', 'تصویر پیدا نشد.');
            return;
        }
        if (!function_exists('imagecreatefromstring')) {
            Response::error(500, 'gd_missing', 'پردازش تصویر در سرور فعال نیست.');
            return;
        }
        $image = @imagecreatefromstring($row['image_data']);
        if (!$image) {
            Response::error(500, 'invalid_image', 'خواندن تصویر ممکن نیست.');
            return;
        }
        $originalSize = strlen($row['image_data']);
        $targetSize = min(512 * 1024, (int) floor($originalSize * 0.75));
        $compressed = false;
        for ($quality = 60; $quality >= 10; $quality -= 10) {
            ob_start();
            $ok = imagejpeg($image, null, $quality);
            $encoded = ob_get_clean();
            if (!$ok || $encoded === false) break;
            if (strlen($encoded) <= $targetSize) {
                $compressed = $encoded;
                break;
            }
        }
        imagedestroy($image);
        if ($compressed === false) {
            Response::error(422, 'compression_failed', 'کاهش بیشتر حجم این عکس ممکن نشد.');
            return;
        }
        $stmt = $pdo->prepare('UPDATE progress_photos SET image_data = ?, updated_at = CURRENT_TIMESTAMP(6)
            WHERE athlete_id = ? AND photo_kind = ? AND updated_at = ? AND image_data = ?');
        $stmt->execute([$compressed, $params['id'], $kind, $row['updated_at'], $row['image_data']]);
        if ($stmt->rowCount() !== 1) {
            Response::error(409, 'photo_changed', 'عکس تغییر کرده است. دوباره تلاش کنید.');
            return;
        }
        Response::ok(['size_bytes' => strlen($compressed)]);
    }

    public static function delete(array $params): void
    {
        $id = self::authorize($params, true);
        $kind = self::kind($params);
        $stmt = Database::connection()->prepare('DELETE FROM progress_photos WHERE athlete_id = ? AND photo_kind = ?');
        $stmt->execute([$id, $kind]);
        Response::ok(['ok' => true]);
    }
}
