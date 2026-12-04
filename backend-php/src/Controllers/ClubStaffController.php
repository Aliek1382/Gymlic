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

final class ClubStaffController
{
    private static function owner(string $club): array
    {
        $user = Auth::requireUser();
        Acl::require(Acl::hasClubRole($user['id'], $club, ['owner']), 'مدیریت دسترسی پذیرش در اختیار مالک باشگاه است.');
        return $user;
    }

    public static function index(array $params): void
    {
        self::owner($params['id']);
        $pdo = Database::connection();
        $members = $pdo->prepare("SELECT m.id,m.status,p.first_name,p.last_name
            FROM memberships m JOIN profiles p ON p.id=m.user_id
            WHERE m.club_id=? AND m.role='reception' ORDER BY m.joined_at DESC");
        $members->execute([$params['id']]);
        $invites = $pdo->prepare("SELECT id,code,first_name,expires_at FROM invitations
            WHERE club_id=? AND invited_role='reception' AND status='pending' AND expires_at>NOW() ORDER BY created_at DESC");
        $invites->execute([$params['id']]);
        Response::ok(['members' => $members->fetchAll(), 'invites' => $invites->fetchAll()]);
    }

    public static function invite(array $params): void
    {
        $user = self::owner($params['id']);
        $data = Validate::body();
        $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
        if ($name === '' || mb_strlen($name) > 120) {
            Response::error(422, 'invalid_staff_name', 'نام مسئول پذیرش را وارد کنید.');
            return;
        }
        Database::connection()->prepare("INSERT INTO invitations
            (id,code,club_id,invited_role,status,created_by,expires_at,first_name)
            VALUES (?,?,?,'reception','pending',?,DATE_ADD(NOW(), INTERVAL 7 DAY),?)")
            ->execute([Uuid::v4(), Uuid::v4(), $params['id'], $user['id'], $name]);
        Response::ok(['ok' => true], 201);
    }

    public static function status(array $params): void
    {
        self::owner($params['id']);
        $status = Validate::body()['status'] ?? null;
        if (!in_array($status, ['active', 'suspended'], true)) {
            Response::error(422, 'invalid_staff_status', 'وضعیت دسترسی معتبر نیست.');
            return;
        }
        Database::connection()->prepare("UPDATE memberships SET status=?
            WHERE id=? AND club_id=? AND role='reception'")->execute([$status, $params['staff'], $params['id']]);
        Response::ok(['ok' => true]);
    }

    /** Called by the existing invitation transaction while its row is locked. */
    public static function accept(PDO $pdo, array $invite, array $user): void
    {
        $account = $pdo->prepare('SELECT account_type FROM profiles WHERE id=? FOR UPDATE');
        $account->execute([$user['id']]);
        $role = $account->fetchColumn();
        if ($role !== null && $role !== 'club') {
            throw new \RuntimeException('account_type_mismatch');
        }
        $club = $pdo->prepare("SELECT 1 FROM clubs WHERE id=? AND status='active'");
        $club->execute([$invite['club_id']]);
        if (!$club->fetchColumn() || !Acl::hasClubRole($invite['created_by'], $invite['club_id'], ['owner'])) {
            throw new \RuntimeException('invitation_not_found');
        }
        $existing = $pdo->prepare("SELECT 1 FROM memberships WHERE user_id=? AND (club_id=? OR status='active')");
        $existing->execute([$user['id'], $invite['club_id']]);
        if ($existing->fetchColumn()) {
            throw new \RuntimeException('already_member');
        }
        $pdo->prepare("UPDATE profiles SET account_type='club', first_name=COALESCE(first_name, ?) WHERE id=?")
            ->execute([$invite['first_name'], $user['id']]);
        $pdo->prepare("INSERT INTO memberships (id,club_id,user_id,role,status) VALUES (?,?,?,'reception','active')")
            ->execute([Uuid::v4(), $invite['club_id'], $user['id']]);
        $pdo->prepare("UPDATE invitations SET status='accepted',accepted_by=?,accepted_at=NOW() WHERE id=?")
            ->execute([$user['id'], $invite['id']]);
    }
}
