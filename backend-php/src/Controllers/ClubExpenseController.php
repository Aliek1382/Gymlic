<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\Response;
use Gymlic\Uuid;
use Gymlic\Validate;
use PDO;

final class ClubExpenseController
{
    private static function authorize(string $clubId): PDO
    {
        $user = Auth::requireUser();
        Acl::require(Acl::hasClubRole($user['id'], $clubId, ['owner']), 'مدیریت هزینه‌ها فقط در اختیار مالک باشگاه است.');
        if (!Database::hasTable('club_expenses')) {
            Response::error(503, 'migration_required', 'به‌روزرسانی دیتابیس ثبت هزینه‌های باشگاه لازم است.');
            exit;
        }
        return Database::connection();
    }

    public static function index(array $params): void
    {
        $pdo = self::authorize($params['id']);
        $stmt = $pdo->prepare('SELECT id,title,category,amount_toman,occurred_at
            FROM club_expenses WHERE club_id=? ORDER BY occurred_at DESC,created_at DESC,id');
        $stmt->execute([$params['id']]);
        Response::ok(['items' => array_map(static function (array $row): array {
            $row['amount_toman'] = (int)$row['amount_toman'];
            return $row;
        }, $stmt->fetchAll())]);
    }

    public static function save(array $params): void
    {
        $pdo = self::authorize($params['id']);
        $data = Validate::body();
        $title = is_string($data['title'] ?? null) ? trim($data['title']) : '';
        $category = $data['category'] ?? null;
        $amount = $data['amount_toman'] ?? null;
        $date = $data['occurred_at'] ?? null;
        if ($title === '' || mb_strlen($title) > 150 || !in_array($category, ['rent', 'payroll', 'utilities', 'equipment', 'other'], true)
            || !is_int($amount) || $amount < 1 || $amount > 99999999999999
            || !is_string($date) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
            || !checkdate((int)substr($date, 5, 2), (int)substr($date, 8, 2), (int)substr($date, 0, 4))) {
            Response::error(422, 'invalid_club_expense', 'عنوان، نوع، تاریخ و مبلغ هزینه را بررسی کنید.');
            return;
        }
        if (isset($params['expense'])) {
            $pdo->prepare('UPDATE club_expenses SET title=?,category=?,amount_toman=?,occurred_at=? WHERE id=? AND club_id=?')
                ->execute([$title, $category, $amount, $date, $params['expense'], $params['id']]);
            Response::ok(['ok' => true]);
            return;
        }
        $id = Uuid::v4();
        $pdo->prepare('INSERT INTO club_expenses (id,club_id,title,category,amount_toman,occurred_at) VALUES (?,?,?,?,?,?)')
            ->execute([$id, $params['id'], $title, $category, $amount, $date]);
        Response::ok(['id' => $id], 201);
    }

    public static function remove(array $params): void
    {
        $pdo = self::authorize($params['id']);
        $stmt = $pdo->prepare('DELETE FROM club_expenses WHERE id=? AND club_id=?');
        $stmt->execute([$params['expense'], $params['id']]);
        Response::ok(['ok' => true]);
    }
}
