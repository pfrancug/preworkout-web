/**
 * System prompt + fact pack for the AI: profile and code-computed stats
 * (7 / 28 days), recent diary rows, active plan and recent workouts.
 */
import type { DB } from '../db.ts';

import { diaryRows } from '../analytics/body.ts';
import {
  addDays,
  analyticsSummary,
  resolveRange,
  todayKey,
} from '../analytics/index.ts';
import { getPlan, listPlans } from '../training/plans.ts';
import { listWorkouts } from '../training/workouts.ts';
import {
  EXERCISE_NAME_RULE,
  FACTS_RULE,
  languageName,
  PERSONA,
  SAFETY_RULE,
} from './prompts.ts';
import { getProfile } from './tools.ts';

const RAW_DIARY_DAYS = 14;
const RECENT_WORKOUTS = 5;

export const buildFacts = (db: DB, personId: string) => {
  const today = todayKey();
  const last7 = analyticsSummary(db, personId, resolveRange({ days: 7 }), 0);
  const last28 = analyticsSummary(db, personId, resolveRange({ days: 28 }), 10);
  const activeSummary = listPlans(db, personId).find((p) => p.isActive);
  const plan = activeSummary ? getPlan(db, personId, activeSummary.id) : null;

  return {
    profile: getProfile(db, personId),
    last7Days: { ...last7, exercises: undefined },
    last28Days: last28,
    recentDiary: diaryRows(db, personId, {
      from: addDays(today, -(RAW_DIARY_DAYS - 1)),
      to: today,
      days: RAW_DIARY_DAYS,
    }).map(({ completed, ...r }) => ({ ...r, completed: completed === 1 })),
    activePlan: plan
      ? {
          name: plan.name,
          goal: plan.goal,
          startDate: plan.startDate,
          endDate: plan.endDate,
          days: plan.days.map((d) => ({
            name: d.name,
            week: d.week,
            exercises: d.exercises.length,
          })),
        }
      : null,
    recentWorkouts: listWorkouts(db, personId, null, null)
      .slice(0, RECENT_WORKOUTS)
      .map((w) => ({
        date: w.date,
        title: w.title,
        plan: w.planDayName ? `${w.planName ?? ''}: ${w.planDayName}` : null,
        exercises: w.exerciseNames,
        sets: w.setCount,
        setNotes: w.setNotes,
        rpe: w.rpe,
        durationMin: w.durationMin,
      })),
  };
};

export const buildSystemPrompt = (
  db: DB,
  personId: string,
  lang: string,
  conversationSummary?: string,
): string => {
  const language = languageName(lang);
  const facts = JSON.stringify(buildFacts(db, personId));

  return [
    PERSONA,
    `Always answer in ${language}. Be concise and practical; use short lists and tables where helpful.`,
    FACTS_RULE,
    'For other date ranges, a cycle report, exercise progress, the sets of logged workouts with their per-set notes (get_workout_log), notes or exercise progressions, call the tools. For programming advice (progressions, deloads, volume, protein, rate of weight change), read the coach notes with get_coach_notes and follow them.',
    'When the user wants a new training plan from recent workouts, read get_workout_log (and the profile if needed), get_coach_notes for periodization and progressions, search_exercises for every exercise you will include, then call propose_training_plan. Infer days per week, cycle length and targets from history unless the user already stated them — do not ask clarifying questions. That tool only proposes; never say the plan is already saved.',
    'Before you suggest or name exercises (a workout, a progression, an alternative), call search_exercises (e.g. "push", "pull-up progression", "dip") and use only exercises it returns, with their exact library names. Call calculate_daily_calories only when the user asks about calories or a nutrition goal.',
    SAFETY_RULE,
    EXERCISE_NAME_RULE,
    `FACTS: ${facts}`,
    conversationSummary?.trim() ? conversationSummary.trim() : '',
  ]
    .filter(Boolean)
    .join('\n\n');
};
