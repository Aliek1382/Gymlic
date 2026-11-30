<?php
declare(strict_types=1);

namespace Gymlic;

use PDO;

final class ExerciseHistoryLinks
{
    /** A mapping is scoped to one athlete. The original exercise logs remain intact. */
    public static function forAthlete(PDO $pdo, string $athleteId): array
    {
        if (!Database::hasTable('exercise_history_links')) {
            return [];
        }
        $stmt = $pdo->prepare('SELECT l.legacy_key,l.exercise_id,e.name FROM exercise_history_links l
            JOIN exercises e ON e.id=l.exercise_id WHERE l.athlete_id=?');
        $stmt->execute([$athleteId]);
        $links = [];
        foreach ($stmt->fetchAll() as $row) {
            $links[$row['legacy_key']] = ['id' => $row['exercise_id'], 'name' => $row['name']];
        }
        return $links;
    }
}
