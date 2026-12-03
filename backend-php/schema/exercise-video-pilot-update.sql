-- Attach the trial clips to existing shared exercises with an empty video slot.
UPDATE exercises e
JOIN (
    SELECT 'Push-Up' AS name_en, 'push-up' AS slug
    UNION ALL SELECT 'Barbell Squat' AS name_en, 'squat' AS slug
    UNION ALL SELECT 'Barbell Bench Press' AS name_en, 'bench-press' AS slug
    UNION ALL SELECT 'Dumbbell Lateral Raise' AS name_en, 'lateral-raise' AS slug
    UNION ALL SELECT 'Seated Cable Row' AS name_en, 'seated-row' AS slug
    UNION ALL SELECT 'Romanian Deadlift' AS name_en, 'romanian-deadlift' AS slug
    UNION ALL SELECT 'Leg Curl' AS name_en, 'lying-leg-curl' AS slug
    UNION ALL SELECT 'Hammer Curl' AS name_en, 'hammer-curl' AS slug
    UNION ALL SELECT 'Glute Bridge' AS name_en, 'glute-bridge' AS slug
    UNION ALL SELECT 'Dumbbell Front Raise' AS name_en, 'front-raise' AS slug
) clips ON clips.name_en = e.name_en
SET e.video_url = CONCAT('/exercise-guides/video-v1/', clips.slug, '.mp4')
WHERE e.created_by IS NULL AND e.is_hidden = 0
  AND COALESCE(TRIM(e.video_url), '') = '';

INSERT INTO app_settings (setting_key, value)
VALUES ('migration.exercise-video-pilot', '{"applied":true}')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);
