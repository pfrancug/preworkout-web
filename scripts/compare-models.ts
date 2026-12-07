/**
 * 13.8: run the same real scenarios (scripts/model-scenarios.json) against
 * several models and write a markdown report for manual rating.
 *
 *   npm run compare:models -- [--models qwen3.5:9b,other:tag] [options]
 *
 * Options:
 *   --models a,b        Ollama model names (default: OLLAMA_MODEL)
 *   --xai               also run the xAI model (needs XAI_API_KEY)
 *   --only id1,id2      only these scenario ids
 *   --person <id>       person id (default: the first person)
 *   --out <file>        report path (default: docs/research/model-comparison-<time>.md)
 *
 * The database is opened read-only: nothing is saved (reports and proposals
 * are only printed into the report). Each model is loaded by Ollama in turn,
 * so expect a GPU-heavy run of several minutes per model.
 */
import type { LanguageModel } from 'ai';

import { createXai } from '@ai-sdk/xai';
import { Output, stepCountIs, streamText } from 'ai';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { buildSystemPrompt } from '../server/ai/context.ts';
import { proposalSchema } from '../server/ai/planAdjust.ts';
import { adjustmentFacts } from '../server/ai/planAdjust.ts';
import { activePlan } from '../server/ai/planFacts.ts';
import { reportFacts, reportRange } from '../server/ai/prefetch.ts';
import { taskSystemPrompt } from '../server/ai/prompts.ts';
import {
  createOllamaProvider,
  ollamaReasoningEffort,
} from '../server/ai/provider.ts';
import { AI_TASK_CONFIG } from '../server/ai/tasks.ts';
import { createPersonTools } from '../server/ai/tools.ts';
import { resolveRange, todayKey } from '../server/analytics/dates.ts';
import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';
import { queryOne } from '../server/sql.ts';

type Task =
  | 'chat'
  | 'evaluate'
  | 'cycle_summary'
  | 'nutrition_summary'
  | 'plan_adjustment';

interface Scenario {
  id: string;
  task: Task;
  lang: string;
  prompt?: string;
  days?: number;
  from?: string;
  to?: string;
  instructions?: string;
}

interface Candidate {
  provider: 'local' | 'xai';
  name: string;
  model: LanguageModel;
}

interface Result {
  scenario: string;
  model: string;
  firstTokenS: number | null;
  totalS: number;
  steps: number;
  tools: string[];
  text: string;
  error: string | null;
}

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);

  return i >= 0 ? process.argv[i + 1] : undefined;
};

const list = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

loadEnv();
const ollamaUrl = (
  process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434'
).replace(/\/+$/, '');
const config = JSON.parse(
  readFileSync(resolve(projectRoot, 'scripts/model-scenarios.json'), 'utf8'),
) as { criteria: string[]; scenarios: Scenario[] };
const only = list(arg('only'));
const scenarios = config.scenarios.filter(
  (s) => only.length === 0 || only.includes(s.id),
);

const ollama = createOllamaProvider(ollamaUrl);
console.log(
  `OLLAMA_REASONING_EFFORT: ${ollamaReasoningEffort() ?? 'default (model decides)'}`,
);
const candidates: Candidate[] = (
  list(arg('models')).length > 0
    ? list(arg('models'))
    : [process.env.OLLAMA_MODEL ?? 'qwen3.5:9b']
).map((name) => ({ provider: 'local', name, model: ollama.chatModel(name) }));
if (process.argv.includes('--xai')) {
  const key = process.env.XAI_API_KEY;
  const name = process.env.XAI_MODEL ?? 'grok-4.7';
  if (key) {
    candidates.push({
      provider: 'xai',
      name,
      model: createXai({ apiKey: key })(name),
    });
  } else {
    console.warn('XAI_API_KEY brak / not set: pomijam xAI / skipping xAI');
  }
}

const { client } = await openDatabase();
const personId =
  arg('person') ??
  (
    await queryOne<{ id: string }>(
      client,
      'SELECT id FROM people ORDER BY created_at LIMIT 1',
    )
  )?.id;
if (!personId) {
  throw new Error('No person in the database');
}

/** System prompt, messages and options for one scenario (null = cannot run). */
const prepare = async (s: Scenario, provider: 'local' | 'xai') => {
  if (s.task === 'chat') {
    return {
      system: await buildSystemPrompt(client, personId, s.lang),
      prompt: s.prompt ?? '',
      tools: createPersonTools(client, personId),
      stopWhen: stepCountIs(AI_TASK_CONFIG.chat.maxSteps[provider]),
      temperature: AI_TASK_CONFIG.chat.temperature[provider],
    };
  }
  if (s.task === 'plan_adjustment') {
    const plan = await activePlan(client, personId);
    if (!plan) {
      return null;
    }
    const today = todayKey();
    const range = plan.startDate
      ? resolveRange({
          from: plan.startDate,
          to: plan.endDate && plan.endDate < today ? plan.endDate : today,
          days: null,
        })
      : resolveRange({ days: 28 });

    return {
      system: taskSystemPrompt(
        'plan_adjustment',
        s.lang,
        await adjustmentFacts(client, personId, plan, range),
        s.instructions,
      ),
      prompt: 'Propose the plan changes now, as JSON matching the schema.',
      output: Output.object({ schema: proposalSchema }),
      temperature: AI_TASK_CONFIG.plan_adjustment.temperature[provider],
    };
  }
  const range = await reportRange(client, personId, {
    type: s.task,
    days: s.days,
    from: s.from,
    to: s.to,
  });

  return {
    system: taskSystemPrompt(
      s.task,
      s.lang,
      await reportFacts(client, personId, s.task, range),
    ),
    prompt: 'Write the report now, based on FACTS.',
    temperature: AI_TASK_CONFIG[s.task].temperature[provider],
  };
};

const run = async (s: Scenario, c: Candidate): Promise<Result | null> => {
  const opts = await prepare(s, c.provider);
  if (!opts) {
    return null;
  }
  const started = Date.now();
  let firstToken: number | null = null;
  let text = '';
  const tools: string[] = [];
  let steps = 0;
  try {
    const result = streamText({
      model: c.model,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(10 * 60 * 1000),
      ...opts,
      onStepFinish: (step) => {
        steps += 1;
        tools.push(...step.toolCalls.map((t) => t.toolName));
      },
    });
    for await (const part of result.textStream) {
      firstToken ??= Date.now();
      text += part;
    }

    return {
      scenario: s.id,
      model: c.name,
      firstTokenS: firstToken === null ? null : (firstToken - started) / 1000,
      totalS: (Date.now() - started) / 1000,
      steps,
      tools,
      text,
      error: null,
    };
  } catch (error) {
    return {
      scenario: s.id,
      model: c.name,
      firstTokenS: null,
      totalS: (Date.now() - started) / 1000,
      steps,
      tools,
      text,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

const results: Result[] = [];
for (const c of candidates) {
  console.log(`\n== Model ${c.name} (${c.provider}) ==`);
  for (const s of scenarios) {
    process.stdout.write(`  ${s.id}… `);
    const r = await run(s, c);
    if (!r) {
      console.log('pominięty: brak aktywnego planu / skipped: no active plan');
      continue;
    }
    results.push(r);
    console.log(
      r.error
        ? `BŁĄD / ERROR: ${r.error}`
        : `${r.totalS.toFixed(1)} s (1. token ${r.firstTokenS?.toFixed(1) ?? '?'} s, ${r.text.length} zn.)`,
    );
  }
}
client.close();

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const out = resolve(
  projectRoot,
  arg('out') ?? `docs/research/model-comparison-${stamp}.md`,
);
const lines: string[] = [
  `# Model comparison ${new Date().toLocaleString('pl-PL')}`,
  '',
  `Models: ${candidates.map((c) => `\`${c.name}\``).join(', ')}. Person: \`${personId}\`. Ollama: ${ollamaUrl}. Reasoning effort: ${ollamaReasoningEffort() ?? 'default'}.`,
  '',
  '## Criteria (rate 1-5 by hand)',
  '',
  ...config.criteria.map((c) => `- ${c}`),
  '',
  '## Timing',
  '',
  '| Scenario | Model | 1st token (s) | Total (s) | Steps | Tools | Error |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...results.map(
    (r) =>
      `| ${r.scenario} | ${r.model} | ${r.firstTokenS?.toFixed(1) ?? ''} | ${r.totalS.toFixed(1)} | ${r.steps} | ${r.tools.join(', ')} | ${r.error ?? ''} |`,
  ),
  '',
];
for (const s of scenarios) {
  lines.push(`## ${s.id} (${s.task}, ${s.lang})`, '');
  if (s.prompt) {
    lines.push(`> ${s.prompt}`, '');
  }
  for (const r of results.filter((x) => x.scenario === s.id)) {
    lines.push(
      `### ${r.model}`,
      '',
      r.error ? `**Error:** ${r.error}` : r.text.trim(),
      '',
      'Rating: facts _ / language _ / usefulness _ / tools _ / format _',
      '',
    );
  }
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`\nRaport / report: ${out}`);
