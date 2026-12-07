/**
 * Data the code computes before a report task calls the model, so a small
 * local model only interprets numbers (no tool round-trips needed).
 */
import type { IAiReportRequest, ReportType } from '../../shared/ai.ts';
import type { IDateRange } from '../../shared/analytics.ts';
import type { Client } from '@libsql/client';

import { PLANS_IN_USE } from '../../shared/features.ts';
import { diaryRows, nutritionSummary, weightTrend } from '../analytics/body.ts';
import {
  addDays,
  analyticsSummary,
  cycleReport,
  mean,
  resolveRange,
  round,
  todayKey,
} from '../analytics/index.ts';
import { listWorkouts } from '../training/workouts.ts';
import {
  activePlan,
  planAdherence,
  planTargetsVsResults,
} from './planFacts.ts';
import { getNotes, getProfile } from './tools.ts';

const DEFAULT_DAYS: Record<ReportType, number> = {
  evaluate: 7,
  cycle_summary: 28,
  nutrition_summary: 28,
};
const MAX_WORKOUTS = 20;
const MAX_NOTES = 15;
const EXERCISE_LIMIT = 15;

/** Explicit range, else the active plan's cycle (cycle summary), else the default days. */
export const reportRange = async (
  client: Client,
  personId: string,
  req: Pick<IAiReportRequest, 'type' | 'days' | 'from' | 'to'>,
): Promise<IDateRange> => {
  if (req.from || req.days) {
    return resolveRange({
      from: req.from ?? null,
      to: req.to ?? null,
      days: req.days ?? null,
    });
  }
  const today = todayKey();
  const plan =
    PLANS_IN_USE && req.type === 'cycle_summary'
      ? await activePlan(client, personId)
      : null;
  if (plan?.startDate && plan.startDate <= today) {
    const end = plan.endDate && plan.endDate < today ? plan.endDate : today;

    return resolveRange({ from: plan.startDate, to: end, days: null });
  }

  return resolveRange({ to: req.to ?? null, days: DEFAULT_DAYS[req.type] });
};

const compactWorkouts = async (
  client: Client,
  personId: string,
  range: IDateRange,
) =>
  (await listWorkouts(client, personId, range.from, range.to))
    .slice(0, MAX_WORKOUTS)
    .map((w) => ({
      date: w.date,
      title: w.title || null,
      planDay: w.planDayName,
      exercises: w.exerciseNames,
      sets: w.setCount,
      setNotes: w.setNotes,
      rpe: w.rpe,
      durationMin: w.durationMin,
    }));

/** Weekly buckets (from the range start): averages of the logged days. */
const weeklyNutrition = async (
  client: Client,
  personId: string,
  range: IDateRange,
) => {
  const rows = await diaryRows(client, personId, range);
  const weeks: {
    weekFrom: string;
    loggedDays: number;
    avgWeight: number | null;
    avgKcal: number | null;
    avgProtein: number | null;
  }[] = [];
  for (let start = range.from; start <= range.to; start = addDays(start, 7)) {
    const end = addDays(start, 6);
    const week = rows.filter((r) => r.date >= start && r.date <= end);
    const logged = week.filter((r) => (r.kcal ?? 0) > 0);
    const nums = (vals: (number | null)[]) =>
      vals.filter((v): v is number => v !== null && v > 0);
    weeks.push({
      weekFrom: start,
      loggedDays: logged.length,
      avgWeight: round(mean(nums(week.map((r) => r.weight)))),
      avgKcal: round(mean(nums(logged.map((r) => r.kcal))), 0),
      avgProtein: round(mean(nums(logged.map((r) => r.protein))), 0),
    });
  }

  return weeks;
};

export const reportFacts = async (
  client: Client,
  personId: string,
  type: ReportType,
  range: IDateRange,
) => {
  const profile = await getProfile(client, personId);
  const notes = await getNotes(client, personId, range, MAX_NOTES);
  const plan = PLANS_IN_USE ? await activePlan(client, personId) : null;

  if (type === 'nutrition_summary') {
    const prev = (await cycleReport(client, personId, range)).previous;

    return {
      range,
      profile,
      weight: await weightTrend(client, personId, range),
      nutrition: await nutritionSummary(client, personId, range),
      weekly: await weeklyNutrition(client, personId, range),
      previousPeriod: {
        range: prev.range,
        weight: prev.weight,
        nutrition: prev.nutrition,
      },
    };
  }

  if (type === 'cycle_summary') {
    return {
      range,
      profile,
      plan: plan && {
        name: plan.name,
        goal: plan.goal,
        startDate: plan.startDate,
        endDate: plan.endDate,
        weeks: plan.weeks,
        adherence: await planAdherence(client, personId, plan, range),
        targetsVsResults: await planTargetsVsResults(
          client,
          personId,
          plan,
          range,
        ),
      },
      cycle: await cycleReport(client, personId, range),
      workouts: await compactWorkouts(client, personId, range),
      notes,
    };
  }

  const previous = (await cycleReport(client, personId, range)).previous;

  return {
    range,
    profile,
    current: await analyticsSummary(client, personId, range, EXERCISE_LIMIT),
    previousPeriod: previous,
    plan: plan && {
      name: plan.name,
      goal: plan.goal,
      adherence: await planAdherence(client, personId, plan, range),
    },
    workouts: await compactWorkouts(client, personId, range),
    notes,
  };
};
