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
import { getProfile } from './tools.ts';

const RAW_DIARY_DAYS = 14;
const RECENT_WORKOUTS = 5;

const LANGUAGES: Record<string, string> = { pl: 'Polish', en: 'English' };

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
  const language = LANGUAGES[lang.slice(0, 2)] ?? 'English';
  const facts = JSON.stringify(buildFacts(db, personId));

  return [
    'You are an experienced calisthenics coach and nutrition assistant working for a certified calisthenics trainer.',
    `Always answer in ${language}. Be concise and practical; use short lists and tables where helpful.`,
    'FACTS below were computed by code from the database (weights in kg, energy in kcal, dates YYYY-MM-DD). Use these numbers as they are; do not recompute averages or trends yourself.',
    'For other date ranges, a cycle report, exercise progress, notes or exercise progressions, call the tools. Never invent data that is missing — say it is missing.',
    'You give training and nutrition guidance, not medical diagnoses; suggest a doctor for pain or injuries.',
    `FACTS: ${facts}`,
    conversationSummary?.trim() ? conversationSummary.trim() : '',
  ]
    .filter(Boolean)
    .join('\n\n');
};
