-- Canonical exercise-library seed (aliases), extracted from the historical
-- migration db/migrations/012_exercise_aliases.sql. That migration file is
-- unchanged. These UPDATEs depend on the seed rows existing, so they are part
-- of the seed sequence: applying db/seeds after a migration run that skipped
-- the seed INSERTs must still reach the same final aliases. Each UPDATE is
-- guarded by NOT EXISTS on the alias itself (idempotent). Applied by
-- server/seeds.ts right after the INSERT seed files, first boot only.
--
-- Common alternative names (true synonyms only) for existing library exercises,
-- appended to exercises.aliases (JSON array, already in exercises_fts via the
-- update trigger). Checked against the library: each target exists and no alias
-- equals another exercise's name / alias (case, punctuation and plural-insensitive).
-- Separate exercises (Chin-Up, Muscle-Up, ...) are never aliases of each other.

UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Australian Pull-Up') WHERE id = 'inverted-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Australian Pull-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Australian Row') WHERE id = 'inverted-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Australian Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Bodyweight Row') WHERE id = 'inverted-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Bodyweight Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Body Row') WHERE id = 'inverted-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Body Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Press-Up') WHERE id = 'push-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Press-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Hollow Hold') WHERE id = 'hollow-body-hold' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Hollow Hold'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Hollow Body') WHERE id = 'hollow-body-hold' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Hollow Body'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Arch Hold') WHERE id = 'arch-body-hold' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Arch Hold'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Supinated Pull-Up') WHERE id = 'chin-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Supinated Pull-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Underhand Pull-Up') WHERE id = 'chin-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Underhand Pull-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'CTB Pull-Up') WHERE id = 'chest-to-bar-pull-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('CTB Pull-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Freestanding HSPU') WHERE id = 'freestanding-handstand-push-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Freestanding HSPU'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Free HSPU') WHERE id = 'freestanding-handstand-push-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Free HSPU'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Front Lever') WHERE id = 'full-front-lever' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Front Lever'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Back Lever') WHERE id = 'full-back-lever' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Back Lever'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Planche') WHERE id = 'full-planche' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Planche'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Air Squat') WHERE id = 'bodyweight-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Air Squat'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Squat Jump') WHERE id = 'jump-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Squat Jump'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Pistol') WHERE id = 'pistol-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Pistol'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Nordic Curl') WHERE id = 'nordic-hamstring-curl' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Nordic Curl'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Passive Hang') WHERE id = 'dead-hang' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Passive Hang'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Bar Hang') WHERE id = 'dead-hang' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Bar Hang'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Scap Pull-Up') WHERE id = 'scapular-pull-up' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Scap Pull-Up'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Chair Dip') WHERE id = 'bench-dip' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Chair Dip'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Hip Bridge') WHERE id = 'glute-bridge' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Hip Bridge'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Elbow Plank') WHERE id = 'forearm-plank' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Elbow Plank'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Ab Wheel') WHERE id = 'ab-wheel-rollout' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Ab Wheel'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Shoulder Pass-Through') WHERE id = 'shoulder-dislocate' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Shoulder Pass-Through'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Cat Camel') WHERE id = 'cat-cow' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Cat Camel'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Wall Squat') WHERE id = 'wall-sit' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Wall Squat'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Full Bridge') WHERE id = 'back-bridge' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Full Bridge'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Wheel Pose') WHERE id = 'back-bridge' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Wheel Pose'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Rear-Foot-Elevated Split Squat') WHERE id = 'bulgarian-split-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Rear-Foot-Elevated Split Squat'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'RFESS') WHERE id = 'bulgarian-split-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('RFESS'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Single-Leg RDL') WHERE id = 'single-leg-romanian-deadlift' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Single-Leg RDL'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Hanging Knee Tuck') WHERE id = 'hanging-knee-raise' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Hanging Knee Tuck'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Crow') WHERE id = 'crow-pose' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Crow'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Bench Press') WHERE id = 'fedb-barbell-bench-press-medium-grip' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Bench Press'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Barbell Bench Press') WHERE id = 'fedb-barbell-bench-press-medium-grip' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Barbell Bench Press'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Flat Bench Press') WHERE id = 'fedb-barbell-bench-press-medium-grip' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Flat Bench Press'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Back Squat') WHERE id = 'fedb-barbell-squat' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Back Squat'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Deadlift') WHERE id = 'fedb-barbell-deadlift' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Deadlift'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Conventional Deadlift') WHERE id = 'fedb-barbell-deadlift' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Conventional Deadlift'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'RDL') WHERE id = 'fedb-romanian-deadlift' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('RDL'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Barbell Row') WHERE id = 'fedb-bent-over-barbell-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Barbell Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Bent-Over Row') WHERE id = 'fedb-bent-over-barbell-row' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Bent-Over Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Overhead Press') WHERE id = 'fedb-standing-military-press' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Overhead Press'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'OHP') WHERE id = 'fedb-standing-military-press' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('OHP'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Military Press') WHERE id = 'fedb-standing-military-press' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Military Press'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Lat Pulldown') WHERE id = 'fedb-wide-grip-lat-pulldown' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Lat Pulldown'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Seated Row') WHERE id = 'fedb-seated-cable-rows' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Seated Row'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Dumbbell Fly') WHERE id = 'fedb-dumbbell-flyes' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Dumbbell Fly'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Chest Fly') WHERE id = 'fedb-dumbbell-flyes' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Chest Fly'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Pec Deck') WHERE id = 'fedb-butterfly' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Pec Deck'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Machine Fly') WHERE id = 'fedb-butterfly' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Machine Fly'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Cable Fly') WHERE id = 'fedb-cable-crossover' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Cable Fly'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Farmer''s Carry') WHERE id = 'fedb-farmers-walk' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Farmer''s Carry'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Farmer Carry') WHERE id = 'fedb-farmers-walk' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Farmer Carry'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Back Extension') WHERE id = 'fedb-hyperextensions-back-extensions' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Back Extension'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Lateral Raise') WHERE id = 'fedb-side-lateral-raise' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Lateral Raise'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Dumbbell Lateral Raise') WHERE id = 'fedb-side-lateral-raise' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Dumbbell Lateral Raise'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Quad Extension') WHERE id = 'fedb-leg-extensions' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Quad Extension'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Lying Hamstring Curl') WHERE id = 'fedb-lying-leg-curls' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Lying Hamstring Curl'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'C&J') WHERE id = 'fedb-clean-and-jerk' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('C&J'));
UPDATE exercises SET aliases = json_insert(aliases, '$[#]', 'Shrug') WHERE id = 'fedb-barbell-shrug' AND NOT EXISTS (SELECT 1 FROM json_each(exercises.aliases) WHERE lower(value) = lower('Shrug'));
