<?php
declare(strict_types=1);

namespace Gymlic;

final class ClubProfileFields
{
    public const BASIC = ['address' => 500, 'phone' => 32, 'working_hours' => 500];
    public const EXTRA = [
        'city' => 100, 'activities' => 300, 'facilities' => 500,
        'manager_name' => 160, 'manager_phone' => 32,
        'legal_name' => 160, 'national_id' => 30, 'license_number' => 100,
    ];

    public static function ready(): bool
    {
        return Database::hasColumn('clubs', 'profile_details') && Database::hasColumn('clubs', 'terms_accepted_at');
    }

    public static function legalPages(): bool
    {
        return Database::hasColumn('site_pages', 'slug')
            && (int) Database::connection()->query(
                "SELECT COUNT(*) FROM site_pages WHERE slug IN ('terms','privacy') AND is_published=1"
            )->fetchColumn() === 2;
    }

    public static function policy(array $value): array
    {
        $required = is_array($value['required'] ?? null) ? array_filter($value['required'], 'is_string') : [];
        $ready = self::ready();
        return [
            'ready' => $ready,
            'legal_pages_available' => $ready && self::legalPages(),
            'require_terms' => ($value['require_terms'] ?? true) !== false,
            'required' => array_values(array_intersect(array_keys(self::BASIC + self::EXTRA), $required)),
        ];
    }

    public static function extract(array $data): array
    {
        $fields = [];
        foreach (['name' => 255] + self::BASIC + self::EXTRA as $key => $limit) {
            if (!array_key_exists($key, $data)) continue;
            $raw = $data[$key];
            if ($raw !== null && !is_string($raw)) self::reject($key);
            $text = trim($raw ?? '');
            if (in_array($key, ['phone', 'manager_phone', 'national_id'], true)) {
                $text = strtr($text, array_combine(preg_split('//u', '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', -1, PREG_SPLIT_NO_EMPTY), str_split('01234567890123456789')));
            }
            if (mb_strlen($text) > $limit || ($key === 'name' && mb_strlen($text) < 2)
                || (in_array($key, ['phone', 'manager_phone'], true) && $text !== '' && !preg_match('/^\+?[0-9]{8,15}$/D', $text))) {
                self::reject($key);
            }
            $fields[$key] = $text === '' ? null : $text;
        }
        return $fields;
    }

    private static function reject(string $field): never
    {
        Response::json(422, ['error' => ['code' => 'invalid_club_field', 'message' => 'مقدار فیلد باشگاه معتبر نیست.', 'field' => $field]]);
        exit;
    }

    public static function details(array $club): array
    {
        return array_intersect_key(json_decode($club['profile_details'] ?? '{}', true) ?: [], self::EXTRA);
    }
}
