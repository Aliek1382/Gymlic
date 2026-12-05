<?php
declare(strict_types=1);

namespace Gymlic\Controllers;

use Gymlic\Auth;
use Gymlic\Database;
use Gymlic\FirebaseMessaging;
use Gymlic\Response;
use Gymlic\Validate;

final class AndroidPushController
{
    public static function subscribe(): void
    {
        Auth::requireUser();
        if (!Database::hasTable('android_push_devices') || !FirebaseMessaging::configured()) {
            Response::error(503, 'android_push_unavailable', 'ارسال اعلان اندروید هنوز روی سرور فعال نشده است.');
            return;
        }
        $data = Validate::body();
        $device = self::identifier($data['device_id'] ?? null);
        $binding = self::identifier($data['binding_id'] ?? null);
        $token = $data['registration_token'] ?? null;
        if ($device === null || $binding === null || !is_string($token)
            || !preg_match('/^[A-Za-z0-9_:\-]{32,1024}$/D', $token)) {
            Response::error(422, 'invalid_android_device', 'اطلاعات ثبت دستگاه نامعتبر است.');
            return;
        }
        Database::connection()->prepare(
            'INSERT INTO android_push_devices (device_id, session_token, binding_id, registration_token)
             VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE session_token = VALUES(session_token),
             binding_id = VALUES(binding_id), registration_token = VALUES(registration_token)'
        )->execute([$device, Auth::bearerToken(), $binding, $token]);
        Response::ok(['ok' => true]);
    }

    public static function unsubscribe(): void
    {
        Auth::requireUser();
        $device = self::identifier(Validate::body()['device_id'] ?? null);
        if ($device !== null && Database::hasTable('android_push_devices')) {
            Database::connection()->prepare('DELETE FROM android_push_devices WHERE device_id = ? AND session_token = ?')
                ->execute([$device, Auth::bearerToken()]);
        }
        Response::ok(['ok' => true]);
    }

    public static function test(): void
    {
        $user = Auth::requireUser();
        $device = self::identifier(Validate::body()['device_id'] ?? null);
        if ($device !== null && self::sendToUser((string) $user['id'], null, $device, Auth::bearerToken()) > 0) {
            Response::ok(['ok' => true]);
            return;
        }
        Response::error(503, 'android_push_unavailable', 'ارسال اعلان آزمایشی به این دستگاه انجام نشد.');
    }

    public static function sendToUser(string $userId, ?string $notificationId, ?string $deviceId = null, ?string $sessionToken = null): int
    {
        try {
            if (!FirebaseMessaging::configured() || !Database::hasTable('android_push_devices')) {
                return 0;
            }
            $pdo = Database::connection();
            $sql = 'SELECT d.device_id, d.binding_id, d.registration_token FROM android_push_devices d
                    JOIN sessions s ON s.token = d.session_token
                    JOIN profiles p ON p.id = s.user_id
                    WHERE s.user_id = ? AND s.expires_at > NOW() AND p.is_suspended = 0';
            $args = [$userId];
            if ($deviceId !== null) {
                $sql .= ' AND d.device_id = ? AND d.session_token = ?';
                $args[] = $deviceId;
                $args[] = $sessionToken;
            }
            $query = $pdo->prepare($sql);
            $query->execute($args);
            $sent = 0;
            foreach ($query->fetchAll() as $row) {
                // No notification text or identity is sent to FCM or the lock screen.
                $result = FirebaseMessaging::send($row['registration_token'], [
                    'binding_id' => $row['binding_id'],
                    'path' => $notificationId === null ? '/notifications' : '/notifications?notification=' . $notificationId,
                    'kind' => $deviceId === null ? 'notification' : 'test',
                ]);
                if ($result === 'accepted') {
                    $sent++;
                } elseif ($result === 'unregistered') {
                    $pdo->prepare('DELETE FROM android_push_devices WHERE device_id = ? AND registration_token = ?')
                        ->execute([$row['device_id'], $row['registration_token']]);
                }
            }
            return $sent;
        } catch (\Throwable $error) {
            error_log('Android push delivery failed');
            return 0;
        }
    }

    private static function identifier(mixed $value): ?string
    {
        return is_string($value) && preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D', $value) ? $value : null;
    }
}
