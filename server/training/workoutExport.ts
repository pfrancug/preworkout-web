/**
 * Temporary, compact Markdown export of workout logs (web download).
 * Token-lean for pasting into an agent; not a stable public format.
 */
import type { IWorkout, IWorkoutSet } from '../../shared/training.ts';
import type { DB } from './util.ts';

import { formatSetSteps } from '../../shared/workoutSets.ts';
import { getWorkout, listWorkouts } from './workouts.ts';

const todayInWarsaw = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' });

const oneLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

const formatNum = (value: number): string => {
  if (Number.isInteger(value)) {
    return String(value);
  }
  const rounded = Math.round(value * 100) / 100;

  return String(rounded);
};

/** `25s`, `9:30`, or `1:02:03`. */
const formatTime = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) {
    return `${total}s`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours === 0) {
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }

  return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
};

/** One set, e.g. `8×25kg`, `30s`, `2000m/9:30`, `12`, `w8×20kg@RPE8`. */
export const formatExportSet = (set: IWorkoutSet, isCombo: boolean): string => {
  const parts: string[] = [];
  const stepped = isCombo ? formatSetSteps(set, '') : null;
  const stepText = stepped
    ?.replace(/ \/ /g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '');

  if (stepText) {
    parts.push(stepText);
    if (set.weightKg) {
      parts[0] += `×${formatNum(set.weightKg)}kg`;
    }
  } else if (
    set.distanceM !== null ||
    (set.durationSeconds !== null &&
      set.reps === null &&
      set.holdSeconds === null)
  ) {
    const bits: string[] = [];
    if (set.distanceM !== null) {
      bits.push(`${formatNum(set.distanceM)}m`);
    }
    if (set.durationSeconds !== null) {
      bits.push(formatTime(set.durationSeconds));
    }
    parts.push(bits.join('/'));
  } else if (set.holdSeconds !== null && set.reps === null) {
    let hold = `${formatNum(set.holdSeconds)}s`;
    if (set.weightKg) {
      hold += `×${formatNum(set.weightKg)}kg`;
    }
    parts.push(hold);
  } else if (set.reps !== null) {
    parts.push(
      set.weightKg
        ? `${set.reps}×${formatNum(set.weightKg)}kg`
        : String(set.reps),
    );
  } else if (set.durationSeconds !== null) {
    parts.push(formatTime(set.durationSeconds));
  } else if (set.weightKg) {
    parts.push(`${formatNum(set.weightKg)}kg`);
  }

  if (parts.length === 0) {
    return '';
  }
  let text = parts.join('');
  if (set.isWarmup) {
    text = `w${text}`;
  }
  if (set.rpe !== null) {
    text += `@RPE${formatNum(set.rpe)}`;
  }

  return text;
};

/** Collapse identical consecutive sets: `8×25kg, 8×25kg, 8×25kg` → `3×8×25kg`. */
export const collapseSetTokens = (tokens: string[]): string => {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let count = 1;
    while (i + count < tokens.length && tokens[i + count] === tokens[i]) {
      count++;
    }
    out.push(count > 1 ? `${count}×${tokens[i]}` : tokens[i]);
    i += count;
  }

  return out.join(', ');
};

const loadNames = (db: DB, ids: string[]): Map<string, string> => {
  const names = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  const chunk = 40;
  for (let i = 0; i < unique.length; i += chunk) {
    const slice = unique.slice(i, i + chunk);
    const rows = db
      .prepare(
        `SELECT id, name FROM exercises WHERE id IN (${slice.map(() => '?').join(',')})`,
      )
      .all(...slice) as { id: string; name: string }[];
    for (const row of rows) {
      names.set(row.id, row.name);
    }
  }

  return names;
};

const exerciseLabel = (
  exercise: IWorkout['exercises'][number],
  names: Map<string, string>,
): string => {
  const ids =
    exercise.sequence.length > 1
      ? exercise.sequence
      : [exercise.exerciseId, ...exercise.sequence].filter(
          (id, index, all) => all.indexOf(id) === index,
        );
  const label = ids
    .map((id) => oneLine(names.get(id) ?? '?'))
    .filter(Boolean)
    .join(' + ');
  const variant = exercise.variant ? oneLine(exercise.variant) : '';

  return variant ? `${label} (${variant})` : label;
};

const formatWorkout = (
  workout: IWorkout,
  names: Map<string, string>,
): string => {
  const title = oneLine(workout.title);
  let heading = `## ${workout.date}`;
  if (title) {
    heading += ` ${title}`;
  }
  if (workout.durationMin !== null) {
    heading += ` (${workout.durationMin} min)`;
  }
  if (workout.rpe !== null) {
    heading += ` @RPE${formatNum(workout.rpe)}`;
  }
  const lines = [heading];
  const notes = oneLine(workout.notes);
  if (notes) {
    lines.push(notes);
  }
  for (const exercise of workout.exercises) {
    const isCombo = exercise.sequence.length > 1;
    const tokens = exercise.sets
      .map((set) => formatExportSet(set, isCombo))
      .filter(Boolean);
    const sets = collapseSetTokens(tokens);
    const name = exerciseLabel(exercise, names) || '?';
    const exerciseNotes = oneLine(exercise.notes);
    let line = sets ? `- ${name}: ${sets}` : `- ${name}`;
    if (exerciseNotes) {
      line += ` — ${exerciseNotes}`;
    }
    lines.push(line);
  }

  return lines.join('\n');
};

export const exportFilename = (day = todayInWarsaw()): string =>
  `preworkout-workouts-${day}.md`;

/** Newest first. `from`/`to` are inclusive `YYYY-MM-DD`, or null for all. */
export const exportWorkoutsMarkdown = (
  db: DB,
  personId: string,
  from: string | null,
  to: string | null,
  limit: number | null = null,
): string => {
  const all = listWorkouts(db, personId, from, to);
  const summaries = limit ? all.slice(0, limit) : all;
  const workouts = summaries
    .map((row) => getWorkout(db, personId, row.id))
    .filter((workout): workout is IWorkout => workout !== null);
  const nameIds = workouts.flatMap((workout) =>
    workout.exercises.flatMap((exercise) => [
      exercise.exerciseId,
      ...exercise.sequence,
    ]),
  );
  const names = loadNames(db, nameIds);
  const day = todayInWarsaw();
  const blocks = [
    `# Treningi — ${day}`,
    'kg, s, m',
    ...workouts.map((workout) => formatWorkout(workout, names)),
  ];

  return `${blocks.join('\n\n')}\n`;
};
