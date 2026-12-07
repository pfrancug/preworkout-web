/**
 * One-tap plan from recent workouts + profile. Reuses the chat
 * `propose_training_plan` tool flow, then saves the plan (chat does not).
 */
import type { ITrainingPlan } from '../../shared/training.ts';
import type { DB } from '../db.ts';
import type { ProposePlanSink } from './proposePlan.ts';
import type { ResolvedModel } from './provider.ts';
import type { Client } from '@libsql/client';

import { generateText, stepCountIs } from 'ai';

import { proposedPlanToInput } from '../../shared/training.ts';
import { createPlan } from '../training/plans.ts';
import { buildFacts } from './context.ts';
import {
  CHAT_EXERCISE_NAME_RULE,
  languageName,
  PLAN_GENERATE_INSTRUCTIONS,
  SAFETY_RULE,
} from './prompts.ts';
import { xaiChatProviderOptions } from './provider.ts';
import { errorMessage } from './stream.ts';
import { createPersonTools } from './tools.ts';

const PLAN_MAX_STEPS = { xai: 12, local: 8 } as const;

const PLAN_USER_MESSAGE =
  'Create a training plan from my recent workouts and profile. Infer days per week, cycle length and targets from history. Call the tools you need, then propose_training_plan. Do not ask questions.';

const NUDGE_MESSAGE =
  'Call propose_training_plan now with a complete plan based on the tool results and FACTS. Use only library exercise names. Do not ask questions.';

export const buildPlanSystemPrompt = async (
  db: DB,
  client: Client,
  personId: string,
  lang: string,
): Promise<string> => {
  const language = languageName(lang);
  const facts = JSON.stringify(await buildFacts(db, client, personId));

  return [
    'You are an experienced, friendly calisthenics and strength coach preparing a training plan for this person.',
    `Always write plan names, day names, notes and the rationale in ${language}. Keep exercise names in English, canonical library spelling.`,
    PLAN_GENERATE_INSTRUCTIONS,
    SAFETY_RULE,
    CHAT_EXERCISE_NAME_RULE,
    `FACTS: ${facts}`,
  ].join('\n\n');
};

export const generateAndSavePlan = async (
  db: DB,
  client: Client,
  personId: string,
  lang: string,
  resolved: ResolvedModel,
  abortSignal: AbortSignal,
): Promise<ITrainingPlan> => {
  const sink: ProposePlanSink = {};
  const system = await buildPlanSystemPrompt(db, client, personId, lang);
  const tools = createPersonTools(db, client, personId, sink);
  const providerOptions =
    resolved.provider === 'xai' ? xaiChatProviderOptions() : undefined;
  const temperature = resolved.provider === 'xai' ? 0.7 : 0.6;

  const first = await generateText({
    model: resolved.model,
    system,
    messages: [{ role: 'user' as const, content: PLAN_USER_MESSAGE }],
    tools,
    stopWhen: stepCountIs(PLAN_MAX_STEPS[resolved.provider]),
    temperature,
    maxRetries: 0,
    abortSignal,
    providerOptions,
  });

  if (!sink.proposedPlan && !abortSignal.aborted) {
    try {
      await generateText({
        model: resolved.model,
        system,
        messages: [
          { role: 'user' as const, content: PLAN_USER_MESSAGE },
          ...first.response.messages,
          { role: 'user' as const, content: NUDGE_MESSAGE },
        ],
        tools,
        toolChoice: { type: 'tool', toolName: 'propose_training_plan' },
        stopWhen: stepCountIs(4),
        temperature,
        maxRetries: 0,
        abortSignal,
        providerOptions,
      });
    } catch (error) {
      if (!sink.proposedPlan) {
        throw error instanceof Error ? error : new Error(errorMessage(error));
      }
    }
  }

  if (!sink.proposedPlan) {
    throw new Error(
      'The model did not propose a training plan. Please try again.',
    );
  }

  return createPlan(db, personId, proposedPlanToInput(sink.proposedPlan));
};
