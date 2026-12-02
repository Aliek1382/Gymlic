<?php
declare(strict_types=1);

namespace Gymlic;

final class ClubLinks
{
    public const SUBSCRIPTION = '/finance?tab=subscription';

    public static function member(string $membershipId): string
    {
        return '/members/profile?id=' . rawurlencode($membershipId);
    }

    public static function memberPayment(string $paymentId): string
    {
        return '/member-payments?payment=' . rawurlencode($paymentId);
    }
}
