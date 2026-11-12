# Exercise muscle tags, equipment display, and dataset filter

Shipped 12.11.2026 (Europe/Warsaw).

## What changed

- Library list and exercise detail split muscle tags into **Główne** (primary, from `muscles_primary`) and **Pomocnicze** (the remaining `muscles`). Primary is heavier/filled; secondary is muted/outline. Rows with no primary stay unsplit. List rows stay on one line.
- Equipment is no longer mixed into the muscle line. It is shown separately: a muted dumbbell icon plus tokens in the list, and a labelled **Sprzęt** chip group in the detail view. Meaningless values such as `other` are hidden.
- Dataset filter on the exercises page (and the picker): Free Exercise DB, calisthenics (`martjn`, `rafaeljaime`, `merged`), user-created. Detail view shows a human-readable source label.
- Import builders and create/update use a shared muscle/equipment classifier so new imports do not put `bar` / `floor` / `machine` into `muscles`.

## Case: muscles were already clean

Turso was checked before any write (backup `backups/turso-2026-11-12T02-51-26-039Z`, 1113 exercises). **No equipment-like values were in the `muscles` field.** Tokens such as `bar`, `floor`, `machine`, `foam roll`, `other`, and `vertical bar` live in `equipment`. They looked like muscles only because the list row (after the width fix) joined muscles and equipment with the same `·` separator.

No data migration was applied: nothing to move out of `muscles`, and `other` is hidden in the UI rather than rewritten in Turso. The only unmapped muscle label kept as-is is `full body` (1 exercise, martjn).

## Coverage (1113 exercises)

| Dataset (source) | Count | With primary | Notes                                                                                            |
| ---------------- | ----- | ------------ | ------------------------------------------------------------------------------------------------ |
| free-exercise-db | 858   | 858          | All set from seed `primaryMuscles`.                                                              |
| martjn           | 150   | 150          | From Martjn `primary_muscles`.                                                                   |
| rafaeljaime      | 84    | 84           | Backfilled in 017.                                                                               |
| merged           | 20    | 20           | Martjn + RafaelJaime.                                                                            |
| custom           | 1     | 0            | "Bar Negative Pullover": `muscles` is empty, so primary cannot be inferred safely. Left unsplit. |

Library total with primary: 1112 / 1113. No safe inference was applied (the only row without primary has no muscles).

## Filter values

`free-exercise-db`, `calisthenics` (sources `martjn`, `rafaeljaime`, `merged`), `custom`.
