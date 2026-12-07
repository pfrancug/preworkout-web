/**
 * Temporary, compact Markdown export of workout logs (web download).
 * Token-lean for pasting into an agent; not a stable public format.
 */
import type { IWorkout, IWorkoutSet } from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { formatSetSteps } from '../../shared/workoutSets.ts';
import { queryAll } from '../sql.ts';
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

/**
 * One set, e.g. `8×25kg`, `30s`, `2000m/9:30`, `12`, `w8×20kg@RPE8`,
 * `5 RIR2 +band(red) rest 2:00 "felt easy"`.
 */
export const formatExportSet = (
  set: IWorkoutSet,
  isCombo: boolean,
  isLast = false,
): string => {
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
    let hold =
      set.holdSeconds >= 60
        ? formatTime(set.holdSeconds)
        : `${formatNum(set.holdSeconds)}s`;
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
    if (!oneLine(set.notes ?? '')) {
      return '';
    }
    parts.push('set');
  }
  let text = parts.join('');
  if (set.isWarmup) {
    text = `w${text}`;
  }
  if (set.rpe !== null) {
    text += `@RPE${formatNum(set.rpe)}`;
  }
  if (set.rir !== null) {
    text += ` RIR${set.rir}`;
  }
  if (set.attempts !== null && set.attempts !== undefined) {
    text += ` ${set.attempts} attempts`;
  }
  if (set.assistance && set.assistance !== 'none') {
    const note = oneLine(set.assistanceNote ?? '');
    text += ` +${set.assistance}${note ? `(${note})` : ''}`;
  }
  // The app stores a near-zero rest after an exercise's last set: skip it.
  if (set.restSeconds !== null && !(isLast && set.restSeconds < 10)) {
    text += ` rest ${formatTime(set.restSeconds)}`;
  }
  const notes = oneLine(set.notes ?? '');
  if (notes) {
    text += ` "${notes}"`;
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

const loadNames = async (
  client: Executor,
  ids: string[],
): Promise<Map<string, string>> => {
  const names = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  const chunk = 40;
  for (let i = 0; i < unique.length; i += chunk) {
    const slice = unique.slice(i, i + chunk);
    const rows = await queryAll<{ id: string; name: string }>(
      client,
      `SELECT id, name FROM exercises WHERE id IN (${slice.map(() => '?').join(',')})`,
      slice,
    );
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
  const groupLetters = new Map<string, string>();
  const groupSizes = new Map<string, number>();
  for (const exercise of workout.exercises) {
    if (exercise.groupId) {
      if (!groupLetters.has(exercise.groupId)) {
        groupLetters.set(
          exercise.groupId,
          String.fromCharCode(65 + (groupLetters.size % 26)),
        );
      }
      groupSizes.set(
        exercise.groupId,
        (groupSizes.get(exercise.groupId) ?? 0) + 1,
      );
    }
  }
  const notes = oneLine(workout.notes);
  if (notes) {
    lines.push(notes);
  }
  for (const exercise of workout.exercises) {
    const isCombo = exercise.sequence.length > 1;
    const tokens = exercise.sets
      .map((set, index, all) =>
        formatExportSet(set, isCombo, index === all.length - 1),
      )
      .filter(Boolean);
    const sets = collapseSetTokens(tokens);
    let name = exerciseLabel(exercise, names) || '?';
    if (exercise.kind === 'session') {
      name += ' [session]';
    }
    if (exercise.groupId && (groupSizes.get(exercise.groupId) ?? 0) > 1) {
      name = `[superset ${groupLetters.get(exercise.groupId)}] ${name}`;
    }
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
export const exportWorkoutsMarkdown = async (
  client: Executor,
  personId: string,
  from: string | null,
  to: string | null,
  limit: number | null = null,
): Promise<string> => {
  const all = await listWorkouts(client, personId, from, to);
  const summaries = limit ? all.slice(0, limit) : all;
  const workouts: IWorkout[] = [];
  for (const row of summaries) {
    const workout = await getWorkout(client, personId, row.id);
    if (workout !== null) {
      workouts.push(workout);
    }
  }
  const nameIds = workouts.flatMap((workout) =>
    workout.exercises.flatMap((exercise) => [
      exercise.exerciseId,
      ...exercise.sequence,
    ]),
  );
  const names = await loadNames(client, nameIds);
  const day = todayInWarsaw();
  const blocks = [
    `# Treningi — ${day}`,
    'kg, s, m; w = warm-up; set notes in "quotes"; exercise notes after —; workout notes under the heading',
    ...workouts.map((workout) => formatWorkout(workout, names)),
  ];

  return `${blocks.join('\n\n')}\n`;
};
