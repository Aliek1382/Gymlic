<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\LearningDocument;
use Gymlic\Response;
use Gymlic\Uuid;
use Gymlic\Validate;
use InvalidArgumentException;
use PDO;

final class LearningController
{
    private const AUDIENCES = ['athlete' => 1, 'trainer' => 2, 'club' => 4];
    private const CATEGORIES = ['training', 'nutrition', 'video', 'tips'];
    private const SUMMARY = 'id,title,summary,category,audiences,cover_id,cover_alt,featured,published_at,updated_at,revision';
    private const PAGE_SIZE = 12;

    private static function headers(): void
    {
        header('Cache-Control: private, no-store');
        header('X-Robots-Tag: noindex, nofollow');
    }

    private static function fail(int $status, string $code, string $message): never
    {
        Response::error($status, $code, $message);
        exit;
    }

    private static function admin(): void
    {
        self::headers();
        Auth::requireAdmin('content');
    }

    private static function audience(): int
    {
        self::headers();
        $user = Auth::requireUser();
        $mask = self::AUDIENCES[$user['account_type']] ?? 0;
        if ($mask === 0) {
            self::fail(403, 'forbidden', 'برای مشاهدهٔ آموزش‌ها نقش حساب را انتخاب کنید.');
        }
        return $mask;
    }

    private static function available(): bool
    {
        return Database::hasTable('learning_articles') && Database::hasTable('learning_assets');
    }

    private static function db(): PDO
    {
        if (!self::available()) {
            self::fail(503, 'migration_required', 'به‌روزرسانی «آموزش و نکته» هنوز اجرا نشده است.');
        }
        return Database::connection();
    }

    public static function list(bool $admin = false): void
    {
        if ($admin) {
            self::admin();
            $mask = 0;
        } else {
            $mask = self::audience();
        }
        if (!self::available()) {
            Response::ok(['available' => false, 'items' => [], 'more' => false]);
            return;
        }

        $where = $admin ? [] : ['published_at IS NOT NULL', '(audiences & ?) <> 0'];
        $bind = $admin ? [] : [$mask];
        $category = $_GET['category'] ?? '';
        if (in_array($category, self::CATEGORIES, true)) {
            $where[] = 'category=?';
            $bind[] = $category;
        }
        $status = $_GET['status'] ?? '';
        if ($admin && in_array($status, ['draft', 'published'], true)) {
            $where[] = $status === 'published' ? 'published_at IS NOT NULL' : 'published_at IS NULL';
        }
        $search = is_string($_GET['q'] ?? null) ? mb_substr(trim($_GET['q']), 0, 100) : '';
        if ($search !== '') {
            $where[] = "(title LIKE ? ESCAPE '!' OR summary LIKE ? ESCAPE '!')";
            $term = '%' . strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
            array_push($bind, $term, $term);
        }
        $page = filter_var($_GET['page'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 10000]]);
        $offset = (($page ?: 1) - 1) * self::PAGE_SIZE;
        $limit = self::PAGE_SIZE + 1;
        $order = $admin ? 'updated_at DESC,id DESC' : 'featured DESC,published_at DESC,id DESC';
        $sql = 'SELECT ' . self::SUMMARY . ' FROM learning_articles'
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
            . " ORDER BY $order LIMIT $limit OFFSET $offset";
        $stmt = Database::connection()->prepare($sql);
        $stmt->execute($bind);
        $rows = $stmt->fetchAll();
        Response::ok(['available' => true, 'items' => array_map([self::class, 'cast'], array_slice($rows, 0, self::PAGE_SIZE)),
            'more' => count($rows) > self::PAGE_SIZE]);
    }

    private static function cast(array $row): array
    {
        $row['featured'] = (bool)$row['featured'];
        $row['audiences'] = (int)$row['audiences'];
        $row['revision'] = (int)$row['revision'];
        return $row;
    }

    private static function find(PDO $pdo, string $id, int $mask = 0, bool $lock = false): array
    {
        $filter = $mask ? ' AND published_at IS NOT NULL AND (audiences & ?) <> 0' : '';
        $stmt = $pdo->prepare('SELECT * FROM learning_articles WHERE id=?' . $filter . ($lock ? ' FOR UPDATE' : ''));
        $stmt->execute($mask ? [$id, $mask] : [$id]);
        $row = $stmt->fetch();
        if (!$row) {
            self::fail(404, 'not_found', 'آموزش پیدا نشد.');
        }
        $row['document'] = json_decode($row['document'], true, 32, JSON_THROW_ON_ERROR);
        $row['seo'] = json_decode($row['seo'], true, 8, JSON_THROW_ON_ERROR);
        return self::cast($row);
    }

    private static function assets(PDO $pdo, string $id): array
    {
        $stmt = $pdo->prepare('SELECT id,filename FROM learning_assets WHERE article_id=? ORDER BY filename,id');
        $stmt->execute([$id]);
        return $stmt->fetchAll();
    }

    public static function show(string $id, bool $admin = false): void
    {
        if ($admin) {
            self::admin();
            $mask = 0;
        } else {
            $mask = self::audience();
        }
        $pdo = self::db();
        $row = self::find($pdo, $id, $mask);
        if ($admin) {
            $row['assets'] = self::assets($pdo, $id);
        } else {
            unset($row['seo']);
        }
        Response::ok(['article' => $row]);
    }

    public static function create(): void
    {
        self::admin();
        $pdo = self::db();
        $id = Uuid::v4();
        $pdo->prepare("INSERT INTO learning_articles (id,title,category,document,seo) VALUES (?,?,'tips',?,?)")
            ->execute([$id, 'آموزش بدون عنوان', '{"type":"doc","content":[{"type":"paragraph"}]}', '{}']);
        Response::ok(['id' => $id], 201);
    }

    public static function save(string $id): void
    {
        self::admin();
        $pdo = self::db();
        $data = Validate::body();
        try {
            $title = trim(LearningDocument::text($data['title'] ?? null, 150));
            $summary = trim(LearningDocument::text($data['summary'] ?? '', 300));
            $category = $data['category'] ?? null;
            $audiences = $data['audiences'] ?? null;
            $published = $data['published'] ?? null;
            $featured = $data['featured'] ?? null;
            $revision = $data['revision'] ?? null;
            if ($title === '' || !in_array($category, self::CATEGORIES, true)
                || !is_int($audiences) || $audiences < 1 || $audiences > 7
                || !is_bool($published) || !is_bool($featured) || !is_int($revision)) {
                throw new InvalidArgumentException('عنوان، موضوع، مخاطب یا وضعیت انتشار معتبر نیست.');
            }
            $doc = LearningDocument::clean($data['document'] ?? null);
            $cover = isset($data['cover_id']) ? LearningDocument::imageId($data['cover_id']) : null;
            $coverAlt = trim(LearningDocument::text($data['cover_alt'] ?? '', 250));
            $wp = empty($data['wordpress_url']) ? null : LearningDocument::url($data['wordpress_url'], false);
            $seo = self::seo($data['seo'] ?? []);
            if ($published && ($summary === '' || !LearningDocument::hasContent($doc))) {
                throw new InvalidArgumentException('برای انتشار، خلاصه و محتوای آموزش را تکمیل کنید.');
            }
        } catch (InvalidArgumentException $e) {
            self::fail(422, 'invalid_article', $e->getMessage());
        }

        $pdo->beginTransaction();
        try {
            $current = self::find($pdo, $id, 0, true);
            if ($current['revision'] !== $revision) {
                $pdo->rollBack();
                self::fail(409, 'changed_article', 'این آموزش در جای دیگری تغییر کرده است. قبل از ذخیره، نسخهٔ تازه را باز کنید.');
            }
            $ids = LearningDocument::imageIds($doc, $cover);
            if (array_diff($ids, array_column(self::assets($pdo, $id), 'id'))) {
                $pdo->rollBack();
                self::fail(422, 'invalid_images', 'یکی از تصویرها به این آموزش تعلق ندارد یا حذف شده است.');
            }
            $pdo->prepare('UPDATE learning_articles SET title=?, summary=?, category=?, audiences=?, document=?, cover_id=?,
                cover_alt=?, wordpress_url=?, seo=?, featured=?, published_at=IF(?,COALESCE(published_at,NOW()),NULL),
                revision=revision+1 WHERE id=?')->execute([
                    $title, $summary, $category, $audiences, json_encode($doc, JSON_THROW_ON_ERROR), $cover,
                    $coverAlt, $wp, json_encode((object)$seo, JSON_THROW_ON_ERROR), (int)$featured, (int)$published, $id,
                ]);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        self::show($id, true);
    }

    private static function seo(mixed $source): array
    {
        if (!is_array($source)) {
            throw new InvalidArgumentException('اطلاعات سئو معتبر نیست.');
        }
        $seo = [];
        foreach (['title' => 120, 'description' => 320, 'slug' => 150, 'keyword' => 120, 'social_title' => 150, 'social_description' => 320] as $key => $max) {
            $seo[$key] = trim(LearningDocument::text($source[$key] ?? '', $max));
        }
        if ($seo['slug'] !== '' && !preg_match('/^[\pL\pN]+(?:-[\pL\pN]+)*$/uD', $seo['slug'])) {
            throw new InvalidArgumentException('نامک فقط می‌تواند شامل حروف، اعداد و خط تیره باشد.');
        }
        $seo['canonical'] = empty($source['canonical']) ? '' : LearningDocument::url($source['canonical'], false);
        return $seo;
    }

    public static function delete(string $id): void
    {
        self::admin();
        self::db()->prepare('DELETE FROM learning_articles WHERE id=?')->execute([$id]);
        Response::ok(['ok' => true]);
    }

    public static function image(array $params, bool $admin = false): void
    {
        if ($admin) {
            self::admin();
            $mask = 0;
        } else {
            $mask = self::audience();
        }
        $pdo = self::db();
        $article = self::find($pdo, $params['id'], $mask);
        $id = $params['image'];
        if (!$admin && !in_array($id, LearningDocument::imageIds($article['document'], $article['cover_id']), true)) {
            self::fail(404, 'not_found', 'تصویر پیدا نشد.');
        }
        $stmt = $pdo->prepare('SELECT image_data FROM learning_assets WHERE article_id=? AND id=?');
        $stmt->execute([$params['id'], $id]);
        $image = $stmt->fetchColumn();
        if ($image === false) {
            self::fail(404, 'not_found', 'تصویر پیدا نشد.');
        }
        header('Content-Type: image/jpeg');
        header('X-Content-Type-Options: nosniff');
        echo $image;
    }

    public static function upload(string $article): void
    {
        self::admin();
        $pdo = self::db();
        $bytes = self::compressedImage();
        $filename = mb_substr(basename((string)$_FILES['file']['name']), 0, 145);
        $filename = (pathinfo($filename, PATHINFO_FILENAME) ?: 'عکس') . '.jpg';
        $id = Uuid::v4();
        $pdo->beginTransaction();
        try {
            self::find($pdo, $article, 0, true);
            if (count(self::assets($pdo, $article)) >= 40) {
                $pdo->rollBack();
                self::fail(422, 'image_limit', 'هر آموزش حداکثر ۴۰ عکس دارد. عکس‌های بلااستفاده را پاک کنید.');
            }
            $pdo->prepare('INSERT INTO learning_assets (id, article_id, filename, image_data) VALUES (?,?,?,?)')
                ->execute([$id, $article, $filename, $bytes]);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        Response::ok(['asset' => ['id' => $id, 'filename' => $filename]], 201);
    }

    public static function deleteImage(array $params): void
    {
        self::admin();
        $pdo = self::db();
        $pdo->beginTransaction();
        try {
            $article = self::find($pdo, $params['id'], 0, true);
            if (in_array($params['image'], LearningDocument::imageIds($article['document'], $article['cover_id']), true)) {
                $pdo->rollBack();
                self::fail(409, 'image_in_use', 'ابتدا عکس را از متن یا کاور بردارید و آموزش را ذخیره کنید.');
            }
            $pdo->prepare('DELETE FROM learning_assets WHERE article_id=? AND id=?')->execute([$params['id'], $params['image']]);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        Response::ok(['ok' => true]);
    }

    private static function compressedImage(): string
    {
        $file = $_FILES['file'] ?? [];
        $error = $file['error'] ?? UPLOAD_ERR_NO_FILE;
        if (in_array($error, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || ($file['size'] ?? 0) > 4 * 1024 * 1024) {
            self::fail(413, 'file_too_large', 'حداکثر حجم ورودی عکس ۴ مگابایت است.');
        }
        if ($error !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
            self::fail(400, 'invalid_upload', 'بارگذاری عکس ناموفق بود. محدودیت بارگذاری PHP را هم بررسی کنید.');
        }
        if (!function_exists('imagecreatefromstring')) {
            self::fail(503, 'gd_required', 'افزونهٔ GD برای پردازش تصویر لازم است.');
        }
        $info = @getimagesize($file['tmp_name']);
        if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true) || $info[0] * $info[1] > 16000000) {
            self::fail(422, 'invalid_image', 'عکس باید JPEG، PNG یا WebP و حداکثر ۱۶ مگاپیکسل باشد.');
        }
        $source = @imagecreatefromstring((string)file_get_contents($file['tmp_name']));
        if (!$source) {
            self::fail(422, 'invalid_image', 'خواندن عکس ممکن نیست.');
        }
        $scale = min(1, 1600 / max($info[0], $info[1]));
        $w = max(1, (int)round($info[0] * $scale));
        $h = max(1, (int)round($info[1] * $scale));
        $image = imagecreatetruecolor($w, $h);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imagecopyresampled($image, $source, 0, 0, 0, 0, $w, $h, $info[0], $info[1]);
        unset($source);
        for ($quality = 85; $quality >= 25; $quality -= 10) {
            ob_start();
            $ok = imagejpeg($image, null, $quality);
            $bytes = ob_get_clean();
            if ($ok && is_string($bytes) && $bytes !== '' && strlen($bytes) <= 1024 * 1024) {
                return $bytes;
            }
        }
        self::fail(422, 'compression_failed', 'فشرده‌سازی عکس تا ۱ مگابایت ممکن نشد.');
    }
}
