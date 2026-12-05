<?php
declare(strict_types=1);

namespace Gymlic;

/** Sends data-only FCM messages. Credentials live outside the web root. */
final class FirebaseMessaging
{
    private static ?array $credentials = null;
    private static bool $loaded = false;
    private static ?array $access = null;
    private static bool $oauthFailed = false;

    public static function configured(): bool
    {
        return self::credentials() !== null && function_exists('curl_init') && function_exists('openssl_sign');
    }

    private static function credentials(): ?array
    {
        if (self::$loaded) {
            return self::$credentials;
        }
        self::$loaded = true;
        $config = require __DIR__ . '/../config.php';
        $file = getenv('GYMLIC_FCM_CREDENTIALS') ?: ($config['firebase_service_account_path'] ?? '');
        if (!is_string($file) || $file === '' || !is_readable($file)) {
            return null;
        }
        $data = json_decode((string) file_get_contents($file), true);
        if (is_array($data) && ($data['type'] ?? '') === 'service_account'
            && is_string($data['project_id'] ?? null) && preg_match('/^[a-z0-9-]+$/D', $data['project_id'])
            && is_string($data['client_email'] ?? null) && is_string($data['private_key'] ?? null)) {
            self::$credentials = $data;
        }
        return self::$credentials;
    }

    private static function accessToken(array $credentials): ?string
    {
        if (self::$access !== null && time() < self::$access['expires']) {
            return self::$access['token'];
        }
        if (self::$oauthFailed) {
            return null;
        }
        $encode = static fn (string $value): string => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
        $unsigned = $encode('{"alg":"RS256","typ":"JWT"}') . '.' . $encode(json_encode([
            'iss' => $credentials['client_email'],
            'scope' => 'https://www.googleapis.com/auth/firebase.messaging',
            'aud' => 'https://oauth2.googleapis.com/token',
            'iat' => time(),
            'exp' => time() + 3600,
        ], JSON_THROW_ON_ERROR));
        if (!openssl_sign($unsigned, $signature, $credentials['private_key'], OPENSSL_ALGO_SHA256)) {
            self::$oauthFailed = true;
            return null;
        }
        [$status, $response] = self::post('https://oauth2.googleapis.com/token', http_build_query([
            'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            'assertion' => $unsigned . '.' . $encode($signature),
        ]), ['Content-Type: application/x-www-form-urlencoded']);
        if ($status !== 200 || !is_string($response['access_token'] ?? null)) {
            self::$oauthFailed = true;
            return null;
        }
        self::$access = [
            'token' => $response['access_token'],
            'expires' => time() + max(0, (int) ($response['expires_in'] ?? 0) - 60),
        ];
        return self::$access['token'];
    }

    /** accepted, unregistered or failed */
    public static function send(string $token, array $data): string
    {
        $credentials = self::credentials();
        if ($credentials === null || !self::configured() || ($access = self::accessToken($credentials)) === null) {
            return 'failed';
        }
        [$status, $response] = self::post('https://fcm.googleapis.com/v1/projects/' . $credentials['project_id'] . '/messages:send',
            json_encode(['message' => ['token' => $token, 'data' => $data, 'android' => ['priority' => 'high', 'ttl' => '86400s']]], JSON_THROW_ON_ERROR),
            ['Authorization: Bearer ' . $access, 'Content-Type: application/json']);
        if ($status === 200) {
            return 'accepted';
        }
        foreach ($response['error']['details'] ?? [] as $detail) {
            if (($detail['errorCode'] ?? '') === 'UNREGISTERED') {
                return 'unregistered';
            }
        }
        return 'failed';
    }

    private static function post(string $url, string $body, array $headers): array
    {
        $curl = curl_init($url);
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 2,
            CURLOPT_TIMEOUT => 5,
        ]);
        $payload = curl_exec($curl);
        $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
        curl_close($curl);
        return [$status, is_string($payload) ? (json_decode($payload, true) ?? []) : []];
    }
}
