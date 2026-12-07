/**
 * Compact Markdown for the MCP tools: diary and weight with every reading and
 * its source (PreWorkout app / Apple Health), steps, and Health workouts.
 */
import type { IRowData } from '../../shared/types.ts';
import type { Executor } from '../sql.ts';

import {
  healthNutrition,
  healthStepsDaily,
  healthStepsHours,
  healthWeights,
  listHealthWorkouts,
} from './repository.ts';

const TIME_ZONE = 'Europe/Warsaw';

const num = (value: number | null | undefined, digits = 1): string =>
  value === null || value === undefined
    ? '?'
    : String(Math.round(value * 10 ** digits) / 10 ** digits);

const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

const inRange = (date: string, from: string, to: string): boolean =>
  date >= from && date <= to;

/** "07:12" in the owner's time zone, '' for an unparsable timestamp. */
const clock = (iso: string): string => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return '';
  }

  return new Date(ms).toLocaleTimeString('pl-PL', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
};

export interface IWeightReading {
  date: string;
  time: string;
  value: number;
  source: 'app' | 'health';
  sourceName: string;
}

/**
 * Every weight reading in [from, to], oldest first: values entered in the
 * app (diary), every Apple Health sample, and older Health imports that only
 * live on the diary row (kept when no raw sample covers that day).
 */
export const weightReadings = async (
  client: Executor,
  personId: string,
  rows: IRowData[],
  from: string,
  to: string,
): Promise<IWeightReading[]> => {
  const readings: IWeightReading[] = [];
  const samples = await healthWeights(client, personId, from, to);
  const sampleDays = new Set(samples.map((s) => s.date));
  for (const row of rows) {
    const date = row.date.split('T')[0];
    if (!inRange(date, from, to)) {
      continue;
    }
    if (row.source !== 'health' && row.weight !== null) {
      readings.push({
        date,
        time: '',
        value: row.weight,
        source: 'app',
        sourceName: 'PreWorkout',
      });
    }
    const legacy =
      row.healthWeight ?? (row.source === 'health' ? row.weight : null);
    if (legacy !== null && legacy !== undefined && !sampleDays.has(date)) {
      readings.push({
        date,
        time: '',
        value: legacy,
        source: 'health',
        sourceName: '',
      });
    }
  }
  for (const s of samples) {
    readings.push({
      date: s.date,
      time: clock(s.start_at),
      value: s.value,
      source: 'health',
      sourceName: s.source_name,
    });
  }

  return readings.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.time.localeCompare(b.time) ||
      a.source.localeCompare(b.source),
  );
};

const readingText = (r: IWeightReading): string =>
  `${num(r.value)}${r.time ? ` ${r.time}` : ''} ${r.source === 'app' ? 'app' : `Health${r.sourceName ? ` (${r.sourceName})` : ''}`}`;

/** One value per day: the app entry first, otherwise the last Health reading. */
const dailyWeights = (readings: IWeightReading[]): Map<string, number> => {
  const byDay = new Map<string, number>();
  for (const r of readings) {
    if (r.source === 'health') {
      byDay.set(r.date, r.value);
    }
  }
  for (const r of readings) {
    if (r.source === 'app') {
      byDay.set(r.date, r.value);
    }
  }

  return byDay;
};

export const weightMarkdown = async (
  client: Executor,
  personId: string,
  rows: IRowData[],
  from: string,
  to: string,
): Promise<string> => {
  const readings = await weightReadings(client, personId, rows, from, to);
  const lines = [
    `# Waga ${from} → ${to}`,
    'kg; app = wpisane w PreWorkout, Health = Apple Health (aplikacja źródłowa), godzina gdy znana',
  ];
  if (!readings.length) {
    return [...lines, 'Brak pomiarów.'].join('\n');
  }
  const daily = dailyWeights(readings);
  const dates = [...daily.keys()].sort();
  const values = dates.map((date) => daily.get(date) ?? 0);
  const first = values[0];
  const last = values[values.length - 1];
  lines.push(
    `${dates.length} dni z pomiarem (${readings.length} odczytów); wartość dnia = app, inaczej ostatni odczyt z Health: pierwszy ${num(first)}, ostatni ${num(last)} (${last - first >= 0 ? '+' : ''}${num(last - first)}), min ${num(Math.min(...values))}, max ${num(Math.max(...values))}, średnia ${num(mean(values))}`,
  );
  for (const date of [...dates].reverse()) {
    const items = readings.filter((r) => r.date === date);
    lines.push(`- ${date}: ${items.map(readingText).join('; ')}`);
  }

  return lines.join('\n');
};

type Macro = 'kcal' | 'protein' | 'fat' | 'carbs';
const MACROS: Macro[] = ['kcal', 'protein', 'fat', 'carbs'];

const macroText = (m: Record<Macro, number | null>): string =>
  `${num(m.kcal, 0)} kcal, P${num(m.protein, 0)} F${num(m.fat, 0)} C${num(m.carbs, 0)}`;

const steps = (value: number): string =>
  Math.round(value).toLocaleString('pl-PL').replace(/\s/g, ' ');

/**
 * Diary per day: the app's totals, nutrition logged in other apps via Apple
 * Health, every weight reading with its source, and steps.
 */
export const diaryMarkdown = async (
  client: Executor,
  personId: string,
  rows: IRowData[],
  from: string,
  to: string,
): Promise<string> => {
  const byDay = new Map<string, IRowData[]>();
  for (const row of rows) {
    const date = row.date.split('T')[0];
    if (inRange(date, from, to)) {
      byDay.set(date, [...(byDay.get(date) ?? []), row]);
    }
  }
  const health = new Map(
    (await healthNutrition(client, personId, from, to)).map((d) => [d.date, d]),
  );
  const stepsByDay = new Map(
    (await healthStepsDaily(client, personId, from, to)).map((d) => [
      d.date,
      d.steps,
    ]),
  );
  const readings = await weightReadings(client, personId, rows, from, to);
  const days = [
    ...new Set([
      ...byDay.keys(),
      ...health.keys(),
      ...stepsByDay.keys(),
      ...readings.map((r) => r.date),
    ]),
  ]
    .sort()
    .reverse();

  const sum = (items: IRowData[], key: Macro) => {
    const values = items
      .map((item) => item[key])
      .filter((value): value is number => value !== null);

    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const lines = [
    `# Dziennik ${from} → ${to}`,
    'kcal, P/F/C w g, waga w kg (app = PreWorkout, Health = Apple Health), kroki z Apple Health',
  ];
  const totals: Record<Macro, number[]> = {
    kcal: [],
    protein: [],
    fat: [],
    carbs: [],
  };
  const healthTotals: Record<Macro, number[]> = {
    kcal: [],
    protein: [],
    fat: [],
    carbs: [],
  };
  const stepValues: number[] = [];
  for (const date of days) {
    const items = byDay.get(date) ?? [];
    const parts: string[] = [];
    const macros = Object.fromEntries(
      MACROS.map((key) => [key, sum(items, key)]),
    ) as Record<Macro, number | null>;
    const hasApp = MACROS.some((key) => macros[key] !== null);
    if (hasApp) {
      if (items.some((item) => item.completed !== false)) {
        for (const key of MACROS) {
          const value = macros[key];
          if (value !== null) {
            totals[key].push(value);
          }
        }
      }
      const open = items.every((item) => item.completed === false)
        ? ' (niezamknięty)'
        : '';
      parts.push(`${macroText(macros)}${open}`);
    }
    const fromHealth = health.get(date);
    if (fromHealth) {
      for (const key of MACROS) {
        const value = fromHealth[key];
        if (value !== null) {
          healthTotals[key].push(value);
        }
      }
      const differs =
        hasApp &&
        fromHealth.kcal !== null &&
        macros.kcal !== null &&
        Math.abs(fromHealth.kcal - macros.kcal) >= 1;
      parts.push(
        `Health${fromHealth.sources ? ` (${fromHealth.sources})` : ''}: ${macroText(fromHealth)}${differs ? ' ≠ app' : ''}`,
      );
    }
    const dayReadings = readings.filter((r) => r.date === date);
    if (dayReadings.length) {
      parts.push(`waga ${dayReadings.map(readingText).join('; ')}`);
    }
    const daySteps = stepsByDay.get(date);
    if (daySteps !== undefined) {
      stepValues.push(daySteps);
      parts.push(`${steps(daySteps)} kroków`);
    }
    lines.push(`- ${date}: ${parts.join(' | ')}`);
  }
  if (!days.length) {
    lines.push('Brak wpisów.');
  } else {
    if (totals.kcal.length || totals.protein.length) {
      lines.push(
        `Średnio app (${totals.kcal.length} dni z kcal): ${num(mean(totals.kcal), 0)} kcal, P${num(mean(totals.protein), 0)} F${num(mean(totals.fat), 0)} C${num(mean(totals.carbs), 0)}`,
      );
    }
    if (healthTotals.kcal.length || healthTotals.protein.length) {
      lines.push(
        `Średnio Health (${healthTotals.kcal.length} dni z kcal): ${num(mean(healthTotals.kcal), 0)} kcal, P${num(mean(healthTotals.protein), 0)} F${num(mean(healthTotals.fat), 0)} C${num(mean(healthTotals.carbs), 0)}`,
      );
    }
    if (stepValues.length) {
      lines.push(
        `Kroki średnio (${stepValues.length} dni): ${steps(mean(stepValues) ?? 0)}`,
      );
    }
  }

  return lines.join('\n');
};

export const stepsMarkdown = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
  hourly: boolean,
): Promise<string> => {
  const daily = await healthStepsDaily(client, personId, from, to);
  const lines = [`# Kroki (Apple Health) ${from} → ${to}`];
  if (!daily.length) {
    return [...lines, 'Brak danych o krokach.'].join('\n');
  }
  const values = daily.map((d) => d.steps);
  const best = daily.reduce((a, b) => (b.steps > a.steps ? b : a));
  lines.push(
    `${daily.length} dni: średnio ${steps(mean(values) ?? 0)}, suma ${steps(values.reduce((a, b) => a + b, 0))}, max ${steps(best.steps)} (${best.date}), min ${steps(Math.min(...values))}`,
  );
  const hours = hourly
    ? await healthStepsHours(client, personId, from, to)
    : [];
  for (const day of [...daily].reverse()) {
    const detail = hours
      .filter((h) => h.date === day.date)
      .map((h) => `${String(h.hour).padStart(2, '0')}h ${h.steps}`)
      .join(', ');
    lines.push(
      `- ${day.date}: ${steps(day.steps)}${detail ? ` — ${detail}` : ''}`,
    );
  }

  return lines.join('\n');
};

const minutes = (sec: number): string => {
  const total = Math.round(sec / 60);

  return total >= 60
    ? `${Math.floor(total / 60)} h ${total % 60} min`
    : `${total} min`;
};

/** Workouts recorded by other apps (Apple Watch, Strava, ...) via Apple Health. */
export const healthWorkoutsMarkdown = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<string> => {
  const workouts = await listHealthWorkouts(client, personId, from, to);
  const lines = [`## Aktywności z Apple Health ${from} → ${to}`];
  if (!workouts.length) {
    return [...lines, 'Brak.'].join('\n');
  }
  for (const w of workouts) {
    const parts = [minutes(w.durationSec)];
    if (w.distanceM) {
      parts.push(
        w.distanceM >= 1000
          ? `${num(w.distanceM / 1000, 2)} km`
          : `${num(w.distanceM, 0)} m`,
      );
      if (w.durationSec > 0 && w.distanceM >= 500) {
        const pace = w.durationSec / (w.distanceM / 1000);
        parts.push(
          `tempo ${Math.floor(pace / 60)}:${String(Math.round(pace % 60)).padStart(2, '0')}/km`,
        );
      }
    }
    if (w.kcal) {
      parts.push(`${num(w.kcal, 0)} kcal`);
    }
    if (w.avgHr || w.maxHr) {
      parts.push(
        `HR śr. ${num(w.avgHr, 0)}${w.maxHr ? ` / max ${num(w.maxHr, 0)}` : ''}${w.minHr ? ` / min ${num(w.minHr, 0)}` : ''}`,
      );
    }
    if (w.elevationM) {
      parts.push(`przewyższenie ${num(w.elevationM, 0)} m`);
    }
    if (w.stepCount) {
      parts.push(`${num(w.stepCount, 0)} kroków`);
    }
    if (w.swimStrokes) {
      parts.push(`${num(w.swimStrokes, 0)} ruchów`);
    }
    if (w.indoor !== null) {
      parts.push(w.indoor ? 'w pomieszczeniu' : 'na zewnątrz');
    }
    const source = [w.sourceName, w.device].filter(Boolean).join(', ');
    lines.push(
      `- ${w.date} ${clock(w.start)}–${clock(w.end)} ${w.activityName || `typ ${w.activityType}`}: ${parts.join(', ')}${source ? ` [Health: ${source}]` : ' [Health]'}`,
    );
  }

  return lines.join('\n');
};
