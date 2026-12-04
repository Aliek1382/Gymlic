-- Complete the image library for existing public presets with an empty image.
UPDATE exercises e
JOIN (
    SELECT 'Dumbbell Lunge' AS name_en, '/exercise-guides/50-v1/dumbbell-lunge.webp' AS image_url
    UNION ALL SELECT 'Smith Machine Calf Raise' AS name_en, '/exercise-guides/50-v1/smith-machine-calf-raise.webp' AS image_url
    UNION ALL SELECT 'Barbell Curl' AS name_en, '/exercise-guides/50-v1/barbell-curl.webp' AS image_url
    UNION ALL SELECT 'Ab Machine Crunch' AS name_en, '/exercise-guides/50-v1/ab-machine-crunch.webp' AS image_url
    UNION ALL SELECT 'Stationary Bike' AS name_en, '/exercise-guides/50-v1/stationary-bike.webp' AS image_url
    UNION ALL SELECT 'Decline Barbell Bench Press' AS name_en, '/exercise-guides/50-v1/decline-barbell-bench-press.webp' AS image_url
    UNION ALL SELECT 'Pec Deck Fly' AS name_en, '/exercise-guides/50-v1/pec-deck-fly.webp' AS image_url
    UNION ALL SELECT 'Incline Dumbbell Fly' AS name_en, '/exercise-guides/50-v1/incline-dumbbell-fly.webp' AS image_url
    UNION ALL SELECT 'Chest Dip' AS name_en, '/exercise-guides/50-v1/chest-dip.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Pullover' AS name_en, '/exercise-guides/50-v1/dumbbell-pullover.webp' AS image_url
    UNION ALL SELECT 'Chin-Up' AS name_en, '/exercise-guides/50-v1/chin-up.webp' AS image_url
    UNION ALL SELECT 'Neutral-Grip Lat Pulldown' AS name_en, '/exercise-guides/50-v1/neutral-grip-lat-pulldown.webp' AS image_url
    UNION ALL SELECT 'Straight-Arm Pulldown' AS name_en, '/exercise-guides/50-v1/straight-arm-pulldown.webp' AS image_url
    UNION ALL SELECT 'Chest-Supported Row' AS name_en, '/exercise-guides/50-v1/chest-supported-row.webp' AS image_url
    UNION ALL SELECT 'Rack Pull' AS name_en, '/exercise-guides/50-v1/rack-pull.webp' AS image_url
    UNION ALL SELECT 'Back Extension' AS name_en, '/exercise-guides/50-v1/back-extension.webp' AS image_url
    UNION ALL SELECT 'Goblet Squat' AS name_en, '/exercise-guides/50-v1/goblet-squat.webp' AS image_url
    UNION ALL SELECT 'Bulgarian Split Squat' AS name_en, '/exercise-guides/50-v1/bulgarian-split-squat.webp' AS image_url
    UNION ALL SELECT 'Hack Squat' AS name_en, '/exercise-guides/50-v1/hack-squat.webp' AS image_url
    UNION ALL SELECT 'Sumo Deadlift' AS name_en, '/exercise-guides/50-v1/sumo-deadlift.webp' AS image_url
    UNION ALL SELECT 'Walking Lunge' AS name_en, '/exercise-guides/50-v1/walking-lunge.webp' AS image_url
    UNION ALL SELECT 'Step-Up' AS name_en, '/exercise-guides/50-v1/step-up.webp' AS image_url
    UNION ALL SELECT 'Leg Press Calf Raise' AS name_en, '/exercise-guides/50-v1/leg-press-calf-raise.webp' AS image_url
    UNION ALL SELECT 'Machine Shoulder Press' AS name_en, '/exercise-guides/50-v1/machine-shoulder-press.webp' AS image_url
    UNION ALL SELECT 'Arnold Press' AS name_en, '/exercise-guides/50-v1/arnold-press.webp' AS image_url
    UNION ALL SELECT 'Cable Lateral Raise' AS name_en, '/exercise-guides/50-v1/cable-lateral-raise.webp' AS image_url
    UNION ALL SELECT 'Reverse Pec Deck Fly' AS name_en, '/exercise-guides/50-v1/reverse-pec-deck-fly.webp' AS image_url
    UNION ALL SELECT 'Upright Row' AS name_en, '/exercise-guides/50-v1/upright-row.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Shrug' AS name_en, '/exercise-guides/50-v1/dumbbell-shrug.webp' AS image_url
    UNION ALL SELECT 'Concentration Curl' AS name_en, '/exercise-guides/50-v1/concentration-curl.webp' AS image_url
    UNION ALL SELECT 'EZ-Bar Curl' AS name_en, '/exercise-guides/50-v1/ez-bar-curl.webp' AS image_url
    UNION ALL SELECT 'Spider Curl' AS name_en, '/exercise-guides/50-v1/spider-curl.webp' AS image_url
    UNION ALL SELECT 'Close-Grip Bench Press' AS name_en, '/exercise-guides/50-v1/close-grip-bench-press.webp' AS image_url
    UNION ALL SELECT 'Cable Overhead Triceps Extension' AS name_en, '/exercise-guides/50-v1/cable-overhead-triceps-extension.webp' AS image_url
    UNION ALL SELECT 'Rope Pushdown' AS name_en, '/exercise-guides/50-v1/rope-pushdown.webp' AS image_url
    UNION ALL SELECT 'Bench Dip' AS name_en, '/exercise-guides/50-v1/bench-dip.webp' AS image_url
    UNION ALL SELECT 'Barbell Wrist Curl' AS name_en, '/exercise-guides/50-v1/barbell-wrist-curl.webp' AS image_url
    UNION ALL SELECT 'Reverse Curl' AS name_en, '/exercise-guides/50-v1/reverse-curl.webp' AS image_url
    UNION ALL SELECT 'Bicycle Crunch' AS name_en, '/exercise-guides/50-v1/bicycle-crunch.webp' AS image_url
    UNION ALL SELECT 'Ab Wheel Rollout' AS name_en, '/exercise-guides/50-v1/ab-wheel-rollout.webp' AS image_url
    UNION ALL SELECT 'Side Plank' AS name_en, '/exercise-guides/50-v1/side-plank.webp' AS image_url
    UNION ALL SELECT 'Lying Leg Raise' AS name_en, '/exercise-guides/50-v1/lying-leg-raise.webp' AS image_url
    UNION ALL SELECT 'Mountain Climber' AS name_en, '/exercise-guides/50-v1/mountain-climber.webp' AS image_url
    UNION ALL SELECT 'Rowing Machine' AS name_en, '/exercise-guides/50-v1/rowing-machine.webp' AS image_url
    UNION ALL SELECT 'Stair Climber' AS name_en, '/exercise-guides/50-v1/stair-climber.webp' AS image_url
    UNION ALL SELECT 'Burpee' AS name_en, '/exercise-guides/50-v1/burpee.webp' AS image_url
    UNION ALL SELECT 'Kettlebell Swing' AS name_en, '/exercise-guides/50-v1/kettlebell-swing.webp' AS image_url
    UNION ALL SELECT 'Farmers Walk' AS name_en, '/exercise-guides/50-v1/farmers-walk.webp' AS image_url
    UNION ALL SELECT 'Thruster' AS name_en, '/exercise-guides/50-v1/thruster.webp' AS image_url
    UNION ALL SELECT 'Power Clean' AS name_en, '/exercise-guides/50-v1/power-clean.webp' AS image_url
) guides ON guides.name_en = e.name_en
SET e.image_url = guides.image_url
WHERE e.created_by IS NULL AND e.is_hidden = 0
  AND COALESCE(TRIM(e.image_url), '') = '';

INSERT INTO app_settings (setting_key, value)
VALUES ('migration.exercise-guides-complete', '{"applied":true}')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);
