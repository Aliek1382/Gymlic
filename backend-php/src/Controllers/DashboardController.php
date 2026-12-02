<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Acl;
use Gymlic\Auth;
use Gymlic\Birthdays;
use Gymlic\Cast;
use Gymlic\Database;
use Gymlic\ErrorLog;
use Gymlic\Limits;
use Gymlic\Response;
use Gymlic\WorkoutPeriod;
use Gymlic\Subscriptions;
use PDO;

/**
 * Read-only aggregates. Each of these fired 8-13 parallel Supabase queries
 * from the browser; here one request returns the whole payload, which matters
 * more on a shared host than it did against a managed Postgres.
 */
final class DashboardController
{
    public static function athlete(): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();
        $payload = [];

        foreach (['workout' => 'todays_workout', 'nutrition' => 'nutrition_plan'] as $kind => $key) {
            $extraColumn = ', ' . PlanController::builderModeColumn($kind);
            $scheduleColumns = $kind === 'workout' ? WorkoutPeriod::viewColumns() : '';
            $inEffect = $kind === 'workout' ? WorkoutPeriod::inEffectSql() : '';
            $order = $kind === 'workout' ? WorkoutPeriod::newestSql() : ' ORDER BY assigned_at DESC, id DESC';
            $stmt = $pdo->prepare(
                'SELECT id, title, description, assigned_at' . $extraColumn . $scheduleColumns . ' FROM ' . Acl::planTable($kind) . "
                 WHERE athlete_id = :athlete_id AND status = 'active' AND is_template = 0
                 {$inEffect}{$order} LIMIT 1"
            );
            $stmt->execute(['athlete_id' => $user['id']]);
            $row = $stmt->fetch() ?: null;
            $payload[$key] = $row === null ? null : PlanController::lockForAthlete($kind, [$row])[0];
        }

        // Trainers whose plan has put this athlete on hold (Limits): the
        // athlete sees their plans read-only and can't message them.
        $payload['suspended_trainers'] = [];
        if (Limits::ready()) {
            $trainers = $pdo->prepare('SELECT trainer_id FROM trainer_athletes WHERE athlete_id = :id AND status = \'active\'');
            $trainers->execute(['id' => $user['id']]);
            foreach ($trainers->fetchAll(PDO::FETCH_COLUMN) as $trainerId) {
                Limits::syncTrainer($pdo, (string) $trainerId);
            }
            $stmt = $pdo->prepare(
                "SELECT p.id, p.first_name, p.last_name FROM trainer_athletes ta JOIN profiles p ON p.id = ta.trainer_id
                 WHERE ta.athlete_id = :id AND ta.status = 'active' AND ta.suspended_by_plan = 1"
            );
            $stmt->execute(['id' => $user['id']]);
            $payload['suspended_trainers'] = $stmt->fetchAll();
        }

        Response::ok($payload);
    }

    public static function trainer(): void
    {
        $user = Auth::requireUser();
        $pdo = Database::connection();

        $counts = $pdo->prepare(
            "SELECT
               (SELECT COUNT(*) FROM trainer_athletes
                 WHERE trainer_id = :u1 AND status = 'active') AS athletes_count,
               (SELECT COUNT(*) FROM workout_assignments
                 WHERE trainer_id = :u2 AND status = 'active' AND is_template = 0) AS active_workout_count,
               (SELECT COUNT(*) FROM nutrition_assignments
                 WHERE trainer_id = :u3 AND status = 'active' AND is_template = 0) AS active_nutrition_count,
               (SELECT COUNT(*) FROM workout_assignments
                 WHERE trainer_id = :u4 AND status = 'completed' AND is_template = 0)
               + (SELECT COUNT(*) FROM nutrition_assignments
                 WHERE trainer_id = :u5 AND status = 'completed' AND is_template = 0) AS completed_count"
        );
        $counts->execute([
            'u1' => $user['id'], 'u2' => $user['id'], 'u3' => $user['id'],
            'u4' => $user['id'], 'u5' => $user['id'],
        ]);

        Response::ok([
            'statistics' => Cast::row($counts->fetch(), [], [
                'athletes_count', 'active_workout_count', 'active_nutrition_count', 'completed_count',
            ]),
            'activity' => self::trainerActivity($user['id'], (int) ($_GET['limit'] ?? 10)),
            'drafts'   => self::trainerDrafts($user['id'], 5),
            // The coming week's birthdays (today's notification is sent here
            // too, for a host whose cron isn't set up).
            'birthdays' => self::trainerBirthdays($pdo, $user),
            // The plan card and the grace banner (Limits).
            'plan'     => $user['account_type'] === 'trainer' ? Limits::forTrainer($pdo, $user['id']) : null,
        ]);
    }

    public static function club(array $params): void
    {
        $user = Auth::requireUser();
        $clubId = $params['id'];
        Acl::require(Acl::isClubMember($user['id'], $clubId));

        $pdo = Database::connection();

        $monthStart = date('Y-m-01');
        $prevStart = date('Y-m-01', strtotime('-1 month'));

        $club = $pdo->prepare('SELECT name, member_capacity FROM clubs WHERE id = :id');
        $club->execute(['id' => $clubId]);
        $clubRow = $club->fetch();

        if ($clubRow === false) {
            Response::error(404, 'not_found', 'Club not found.');
            return;
        }

        $stmt = $pdo->prepare(
            "SELECT
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c1 AND role = 'athlete' AND status = 'active') AS member_count,
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c2 AND role = 'athlete' AND status = 'active'
                   AND joined_at >= :month_start) AS members_this_month,
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c3 AND role = 'athlete' AND status = 'active'
                   AND joined_at >= :prev_start AND joined_at < :month_start2) AS members_last_month,
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c4 AND role = 'trainer' AND status = 'active') AS trainer_count,
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c7 AND role = 'trainer' AND status = 'active'
                   AND joined_at >= :month_start5) AS trainers_this_month,
               (SELECT COUNT(*) FROM memberships
                 WHERE club_id = :c8 AND role = 'trainer' AND status = 'active'
                   AND joined_at >= :prev_start3 AND joined_at < :month_start6) AS trainers_last_month,
               (SELECT COALESCE(SUM(amount), 0) FROM revenue_entries
                 WHERE club_id = :c5 AND occurred_at >= :month_start3) AS revenue_this_month,
               (SELECT COALESCE(SUM(amount), 0) FROM revenue_entries
                 WHERE club_id = :c6 AND occurred_at >= :prev_start2 AND occurred_at < :month_start4)
                 AS revenue_last_month"
        );
        $stmt->execute([
            'c1' => $clubId, 'c2' => $clubId, 'c3' => $clubId, 'c4' => $clubId,
            'c5' => $clubId, 'c6' => $clubId, 'c7' => $clubId, 'c8' => $clubId,
            'month_start' => $monthStart, 'month_start2' => $monthStart,
            'month_start3' => $monthStart, 'month_start4' => $monthStart,
            'month_start5' => $monthStart, 'month_start6' => $monthStart,
            'prev_start' => $prevStart, 'prev_start2' => $prevStart, 'prev_start3' => $prevStart,
        ]);

        $attendanceRates = [];
        foreach ([
            'this_month' => [$monthStart, null],
            'last_month' => [$prevStart, $monthStart],
        ] as $key => [$from, $until]) {
            $sql = 'SELECT COUNT(*) AS total, COALESCE(SUM(attended), 0) AS attended
                    FROM class_attendance_logs WHERE club_id = :club_id AND class_date >= :from';
            $bind = ['club_id' => $clubId, 'from' => $from];
            if ($until !== null) {
                $sql .= ' AND class_date < :until';
                $bind['until'] = $until;
            }
            $attendance = $pdo->prepare($sql);
            $attendance->execute($bind);
            $row = $attendance->fetch();
            $total = (int) $row['total'];
            $attendanceRates[$key] = $total === 0 ? 0 : (int) round((int) $row['attended'] / $total * 100);
        }

        // Five weekly buckets across the last 35 days, oldest first — the
        // revenue sparkline on the statistics card.
        $sparkline = array_fill(0, 5, 0.0);
        $buckets = $pdo->prepare(
            'SELECT DATEDIFF(CURDATE(), occurred_at) AS days_ago, amount
             FROM revenue_entries WHERE club_id = :club_id AND occurred_at >= :from'
        );
        $buckets->execute(['club_id' => $clubId, 'from' => date('Y-m-d', strtotime('-34 days'))]);
        foreach ($buckets->fetchAll() as $row) {
            // An entry dated ahead (a fee taken in advance) belongs in the
            // newest bucket rather than off the end of the array.
            $index = min(4, max(0, (int) floor(max(0, (int) $row['days_ago']) / 7)));
            $sparkline[4 - $index] += (float) $row['amount'];
        }

        $series = $pdo->prepare(
            "SELECT DATE_FORMAT(occurred_at, '%Y-%m') AS month, COALESCE(SUM(amount), 0) AS total
             FROM revenue_entries
             WHERE club_id = :club_id AND occurred_at >= :from
             GROUP BY month ORDER BY month ASC"
        );
        $series->execute(['club_id' => $clubId, 'from' => date('Y-m-01', strtotime('-11 months'))]);

        $planDistribution = $pdo->prepare(
            "SELECT COALESCE(cmp.name, 'بدون پلن') AS plan_name, COUNT(*) AS member_count
             FROM memberships m
             LEFT JOIN club_membership_plans cmp ON cmp.id = m.plan_id
             WHERE m.club_id = :club_id AND m.role = 'athlete' AND m.status = 'active'
             GROUP BY plan_name ORDER BY member_count DESC"
        );
        $planDistribution->execute(['club_id' => $clubId]);

        $subscription = $pdo->prepare(
            'SELECT plan_name, status, expires_at FROM subscriptions
             WHERE club_id = :club_id ORDER BY expires_at DESC LIMIT 1'
        );
        $subscription->execute(['club_id' => $clubId]);
        $subscriptionRow = $subscription->fetch() ?: null;
        if ($subscriptionRow !== null) {
            $subscriptionRow['status'] = Subscriptions::status($subscriptionRow['expires_at']);
        }
        $limits = Limits::forClub($pdo, $clubId);

        $recentMembers = $pdo->prepare(
            "SELECT m.id, m.user_id, m.status, m.joined_at,
                    p.first_name, p.last_name, p.phone,
                    cmp.name AS plan_name
             FROM memberships m
             JOIN profiles p ON p.id = m.user_id
             LEFT JOIN club_membership_plans cmp ON cmp.id = m.plan_id
             WHERE m.club_id = :club_id AND m.role = 'athlete'
             ORDER BY m.joined_at DESC LIMIT 10"
        );
        $recentMembers->execute(['club_id' => $clubId]);

        $trainers = $pdo->prepare(
            "SELECT p.id, p.first_name, p.last_name, p.avatar_url
             FROM memberships m
             JOIN profiles p ON p.id = m.user_id
             WHERE m.club_id = :club_id AND m.role = 'trainer' AND m.status = 'active'
             LIMIT 4"
        );
        $trainers->execute(['club_id' => $clubId]);

        Response::ok([
            'club_name'  => $clubRow['name'],
            'statistics' => Cast::row($stmt->fetch(),
                ['revenue_this_month', 'revenue_last_month'],
                [
                    'member_count', 'members_this_month', 'members_last_month',
                    'trainer_count', 'trainers_this_month', 'trainers_last_month',
                ]
            ) + [
                'member_capacity'          => $limits['max_members'],
                'attendance_this_month'    => $attendanceRates['this_month'],
                'attendance_last_month'    => $attendanceRates['last_month'],
                'revenue_sparkline'        => $sparkline,
            ],
            'revenue_series'    => Cast::rows($series->fetchAll(), ['total']),
            'plan_distribution' => Cast::rows($planDistribution->fetchAll(), [], ['member_count']),
            'subscription'      => $subscriptionRow,
            'limits'            => $limits,
            // No paid plan running: the free club plan, with its caps.
            'free_plan'         => !empty($limits['is_free']) ? Limits::freeClubPlan() : null,
            'recent_members'    => $recentMembers->fetchAll(),
            'trainers'          => $trainers->fetchAll(),
        ]);
    }

    /** @return list<array<string, mixed>> */
    private static function trainerBirthdays(PDO $pdo, array $user): array
    {
        if ($user['account_type'] !== 'trainer') {
            return [];
        }
        try {
            Birthdays::sendDue($pdo, $user['id']);
            return Birthdays::upcoming($pdo, $user['id'], 7);
        } catch (\Throwable $e) {
            // A birthday card must never take the dashboard down.
            ErrorLog::exception($e);
            return [];
        }
    }

    private static function trainerActivity(string $trainerId, int $limit): array
    {
        $pdo = Database::connection();
        $rows = [];
        // Old finished plans hidden by the trainer's plan don't show here either.
        $cutoff = Limits::historyCutoff($pdo, $trainerId);

        foreach (['workout', 'nutrition'] as $kind) {
            $stmt = $pdo->prepare(
                'SELECT a.id, a.title, a.description, a.status, a.assigned_at,
                        p.first_name, p.last_name
                 FROM ' . Acl::planTable($kind) . ' a
                 LEFT JOIN profiles p ON p.id = a.athlete_id
                 WHERE a.trainer_id = :trainer_id AND a.status <> \'draft\' AND a.is_template = 0'
                . Limits::historyVisibleSql($cutoff, 'a.') . '
                 ORDER BY a.assigned_at DESC LIMIT ' . $limit
            );
            $stmt->execute(['trainer_id' => $trainerId] + ($cutoff !== null ? ['history_cutoff' => $cutoff] : []));
            foreach ($stmt->fetchAll() as $row) {
                $rows[] = $row + ['kind' => $kind];
            }
        }

        usort($rows, static fn (array $a, array $b) => strcmp($b['assigned_at'], $a['assigned_at']));

        return array_slice($rows, 0, $limit);
    }

    /** Unfinished plans, with whoever they are destined for resolved by name. */
    private static function trainerDrafts(string $trainerId, int $limit): array
    {
        $pdo = Database::connection();
        $rows = [];

        foreach (['workout', 'nutrition'] as $kind) {
            $stmt = $pdo->prepare(
                'SELECT a.id, a.title, a.updated_at, a.athlete_id, a.invitation_id,
                        p.first_name AS athlete_first_name, p.last_name AS athlete_last_name,
                        i.first_name AS invite_first_name, i.last_name AS invite_last_name
                 FROM ' . Acl::planTable($kind) . ' a
                 LEFT JOIN profiles p ON p.id = a.athlete_id
                 LEFT JOIN invitations i ON i.id = a.invitation_id
                 WHERE a.trainer_id = :trainer_id AND a.status = \'draft\' AND a.is_template = 0
                 ORDER BY a.updated_at DESC LIMIT ' . $limit
            );
            $stmt->execute(['trainer_id' => $trainerId]);
            foreach ($stmt->fetchAll() as $row) {
                $rows[] = $row + ['kind' => $kind];
            }
        }

        usort($rows, static fn (array $a, array $b) => strcmp($b['updated_at'], $a['updated_at']));

        return array_slice($rows, 0, $limit);
    }
}
