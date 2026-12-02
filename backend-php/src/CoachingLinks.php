<?php
declare(strict_types=1);

namespace Gymlic;

final class CoachingLinks
{
    public static function athlete(string $athleteId, array $params = []): string
    {
        return '/athletes/profile?' . http_build_query(['id' => $athleteId] + $params, '', '&', PHP_QUERY_RFC3986);
    }

    public static function plan(string $kind, string $athleteId, string $planId): string
    {
        $path = $kind === 'nutrition' ? '/nutrition-programs' : '/workout-programs';
        return $path . '?' . http_build_query(['athlete' => $athleteId, 'plan' => $planId], '', '&', PHP_QUERY_RFC3986);
    }
}
