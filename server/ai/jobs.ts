/**
 * Persistent AI jobs: a closed tab can come back and see a running or
 * finished chat / plan generation / plan adjustment.
 */
import type { IAiJob, IAiJobKind, IAiJobStatus } from '../../shared/ai.ts';
import type { IChatMessage } from '../../shared/types.ts';
import type { Executor } from '../sql.ts';

import { randomUUID } from 'node:crypto';

import { queryAll, queryOne, runSql } from '../sql.ts';

const now = () => new Date().toISOString();

export interface CreateJobInput {
  kind: IAiJobKind;
  lang?: string;
  provider?: string;
  model?: string;
  planId?: string | null;
  assistantMessageId?: number | null;
}

interface JobRow {
  id: string;
  person_id: string;
  kind: IAiJobKind;
  status: IAiJobStatus;
  lang: string | null;
  provider: string | null;
  model: string | null;
  plan_id: string | null;
  proposal_id: string | null;
  assistant_message_id: number | null;
  error: string | null;
  result_json: string | null;
  created_at: string;
  updated_at: string;
}

const toJob = (row: JobRow): IAiJob => ({
  id: row.id,
  personId: row.person_id,
  kind: row.kind,
  status: row.status,
  lang: row.lang,
  provider: row.provider,
  model: row.model,
  planId: row.plan_id,
  proposalId: row.proposal_id,
  assistantMessageId: row.assistant_message_id,
  error: row.error,
  result: row.result_json
    ? (JSON.parse(row.result_json) as Record<string, unknown>)
    : null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const createJob = async (
  client: Executor,
  personId: string,
  input: CreateJobInput,
): Promise<IAiJob> => {
  const id = randomUUID();
  const at = now();
  await runSql(
    client,
    `INSERT INTO ai_jobs (
       id, person_id, kind, status, lang, provider, model, plan_id,
       assistant_message_id, created_at, updated_at
     ) VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      personId,
      input.kind,
      input.lang ?? null,
      input.provider ?? null,
      input.model ?? null,
      input.planId ?? null,
      input.assistantMessageId ?? null,
      at,
      at,
    ],
  );

  return (await getJob(client, personId, id)) as IAiJob;
};

export const getJob = async (
  client: Executor,
  personId: string,
  jobId: string,
): Promise<IAiJob | null> => {
  const row = await queryOne<JobRow>(
    client,
    `SELECT * FROM ai_jobs WHERE id = ? AND person_id = ?`,
    [jobId, personId],
  );

  return row ? toJob(row) : null;
};

export const listJobs = async (
  client: Executor,
  personId: string,
  filters?: { kind?: IAiJobKind; status?: IAiJobStatus | IAiJobStatus[] },
): Promise<IAiJob[]> => {
  const statuses = filters?.status
    ? Array.isArray(filters.status)
      ? filters.status
      : [filters.status]
    : null;
  let sql = `SELECT * FROM ai_jobs WHERE person_id = ?`;
  const params: Array<string | null> = [personId];
  if (filters?.kind) {
    sql += ' AND kind = ?';
    params.push(filters.kind);
  }
  if (statuses && statuses.length > 0) {
    sql += ` AND status IN (${statuses.map(() => '?').join(', ')})`;
    params.push(...statuses);
  }
  sql += ' ORDER BY created_at DESC LIMIT 50';

  return (await queryAll<JobRow>(client, sql, params)).map(toJob);
};

export const runningJob = async (
  client: Executor,
  personId: string,
  kind: IAiJobKind,
): Promise<IAiJob | null> => {
  const row = await queryOne<JobRow>(
    client,
    `SELECT * FROM ai_jobs
       WHERE person_id = ? AND kind = ? AND status IN ('pending', 'running')
       ORDER BY created_at DESC LIMIT 1`,
    [personId, kind],
  );

  return row ? toJob(row) : null;
};

export const finishJob = async (
  client: Executor,
  personId: string,
  jobId: string,
  patch: {
    status: 'done' | 'error';
    error?: string | null;
    planId?: string | null;
    proposalId?: string | null;
    result?: unknown;
  },
): Promise<IAiJob | null> => {
  await runSql(
    client,
    `UPDATE ai_jobs
     SET status = ?, error = ?, plan_id = COALESCE(?, plan_id),
         proposal_id = COALESCE(?, proposal_id),
         result_json = ?, updated_at = ?
     WHERE id = ? AND person_id = ?`,
    [
      patch.status,
      patch.error ?? null,
      patch.planId ?? null,
      patch.proposalId ?? null,
      patch.result === undefined ? null : JSON.stringify(patch.result),
      now(),
      jobId,
      personId,
    ],
  );

  return await getJob(client, personId, jobId);
};

const encodeParts = (message: IChatMessage): string =>
  JSON.stringify(
    message.proposedPlan
      ? [
          {
            ...(message.parts?.[0] ?? { text: '' }),
            proposedPlan: message.proposedPlan,
          },
          ...(message.parts ?? []).slice(1),
        ]
      : (message.parts ?? []),
  );

/** Append one chat message; returns its row id. */
export const appendChatMessage = async (
  client: Executor,
  personId: string,
  message: IChatMessage,
): Promise<number> => {
  const row = (await queryOne<{ n: number }>(
    client,
    `SELECT COALESCE(MAX(sort_index), -1) AS n FROM chat_messages WHERE person_id = ?`,
    [personId],
  ))!;
  const result = await runSql(
    client,
    `INSERT INTO chat_messages (person_id, role, parts, attached_dataset, sort_index, provider, model)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      personId,
      message.role,
      encodeParts(message),
      message.attachedDataset ? JSON.stringify(message.attachedDataset) : null,
      row.n + 1,
      typeof message.provider === 'string'
        ? message.provider.slice(0, 20)
        : null,
      typeof message.model === 'string' ? message.model.slice(0, 100) : null,
    ],
  );

  return Number(result.lastInsertRowid);
};

export const updateChatMessage = async (
  client: Executor,
  personId: string,
  messageId: number,
  message: IChatMessage,
): Promise<void> => {
  await runSql(
    client,
    `UPDATE chat_messages
     SET role = ?, parts = ?, attached_dataset = ?, provider = ?, model = ?
     WHERE id = ? AND person_id = ?`,
    [
      message.role,
      encodeParts(message),
      message.attachedDataset ? JSON.stringify(message.attachedDataset) : null,
      typeof message.provider === 'string'
        ? message.provider.slice(0, 20)
        : null,
      typeof message.model === 'string' ? message.model.slice(0, 100) : null,
      messageId,
      personId,
    ],
  );
};

export const deleteChatMessage = async (
  client: Executor,
  personId: string,
  messageId: number,
): Promise<void> => {
  await runSql(
    client,
    `DELETE FROM chat_messages WHERE id = ? AND person_id = ?`,
    [messageId, personId],
  );
};
