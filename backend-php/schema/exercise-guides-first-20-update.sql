-- Register the first 20 illustrations for existing, visible shared exercises.
UPDATE exercises e
JOIN (
    SELECT 'Barbell Bench Press' AS name_en, 'bench-press' AS slug
    UNION ALL SELECT 'Dumbbell Bench Press' AS name_en, 'dumbbell-bench-press' AS slug
    UNION ALL SELECT 'Incline Barbell Bench Press' AS name_en, 'incline-bench-press' AS slug
    UNION ALL SELECT 'Incline Dumbbell Press' AS name_en, 'incline-dumbbell-press' AS slug
    UNION ALL SELECT 'Push-Up' AS name_en, 'push-up' AS slug
    UNION ALL SELECT 'Dumbbell Fly' AS name_en, 'dumbbell-fly' AS slug
    UNION ALL SELECT 'Pull-Up' AS name_en, 'pull-up' AS slug
    UNION ALL SELECT 'Wide-Grip Lat Pulldown' AS name_en, 'wide-grip-lat-pulldown' AS slug
    UNION ALL SELECT 'Barbell Bent-Over Row' AS name_en, 'barbell-row' AS slug
    UNION ALL SELECT 'One-Arm Dumbbell Row' AS name_en, 'one-arm-dumbbell-row' AS slug
    UNION ALL SELECT 'Crunch' AS name_en, 'crunch' AS slug
    UNION ALL SELECT 'Seated Cable Row' AS name_en, 'seated-row' AS slug
    UNION ALL SELECT 'Barbell Squat' AS name_en, 'squat' AS slug
    UNION ALL SELECT 'Leg Press' AS name_en, 'leg-press' AS slug
    UNION ALL SELECT 'Leg Extension' AS name_en, 'leg-extension' AS slug
    UNION ALL SELECT 'Plank' AS name_en, 'plank' AS slug
    UNION ALL SELECT 'Hip Thrust' AS name_en, 'hip-thrust' AS slug
    UNION ALL SELECT 'Barbell Overhead Press' AS name_en, 'overhead-press' AS slug
    UNION ALL SELECT 'Dumbbell Lateral Raise' AS name_en, 'lateral-raise' AS slug
    UNION ALL SELECT 'Face Pull' AS name_en, 'face-pull' AS slug
) guides ON guides.name_en = e.name_en
SET e.image_url = CONCAT('/exercise-guides/20-v1/', guides.slug, '.webp')
WHERE e.created_by IS NULL AND e.is_hidden = 0
  AND COALESCE(TRIM(e.image_url), '') = ''
  AND COALESCE(TRIM(e.video_url), '') = '';

INSERT INTO app_settings (setting_key, value)
VALUES ('migration.exercise-guides-first-20', '{"applied":true}')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);
