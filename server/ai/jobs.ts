/**
 * Persistent AI jobs: a closed tab can come back and see a running or
 * finished chat / plan generation / plan adjustment.
 */
import type { IAiJob, IAiJobKind, IAiJobStatus } from '../../shared/ai.ts';
import type { IChatMessage } from '../../shared/types.ts';
import type { DB } from '../db.ts';

import { randomUUID } from 'node:crypto';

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

export const createJob = (
  db: DB,
  personId: string,
  input: CreateJobInput,
): IAiJob => {
  const id = randomUUID();
  const at = now();
  db.prepare(
    `INSERT INTO ai_jobs (
       id, person_id, kind, status, lang, provider, model, plan_id,
       assistant_message_id, created_at, updated_at
     ) VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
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
  );

  return getJob(db, personId, id) as IAiJob;
};

export const getJob = (
  db: DB,
  personId: string,
  jobId: string,
): IAiJob | null => {
  const row = db
    .prepare(`SELECT * FROM ai_jobs WHERE id = ? AND person_id = ?`)
    .get(jobId, personId) as JobRow | undefined;

  return row ? toJob(row) : null;
};

export const listJobs = (
  db: DB,
  personId: string,
  filters?: { kind?: IAiJobKind; status?: IAiJobStatus | IAiJobStatus[] },
): IAiJob[] => {
  const statuses = filters?.status
    ? Array.isArray(filters.status)
      ? filters.status
      : [filters.status]
    : null;
  let sql = `SELECT * FROM ai_jobs WHERE person_id = ?`;
  const params: unknown[] = [personId];
  if (filters?.kind) {
    sql += ' AND kind = ?';
    params.push(filters.kind);
  }
  if (statuses && statuses.length > 0) {
    sql += ` AND status IN (${statuses.map(() => '?').join(', ')})`;
    params.push(...statuses);
  }
  sql += ' ORDER BY created_at DESC LIMIT 50';

  return (db.prepare(sql).all(...params) as JobRow[]).map(toJob);
};

export const runningJob = (
  db: DB,
  personId: string,
  kind: IAiJobKind,
): IAiJob | null => {
  const row = db
    .prepare(
      `SELECT * FROM ai_jobs
       WHERE person_id = ? AND kind = ? AND status IN ('pending', 'running')
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(personId, kind) as JobRow | undefined;

  return row ? toJob(row) : null;
};

export const finishJob = (
  db: DB,
  personId: string,
  jobId: string,
  patch: {
    status: 'done' | 'error';
    error?: string | null;
    planId?: string | null;
    proposalId?: string | null;
    result?: unknown;
  },
): IAiJob | null => {
  db.prepare(
    `UPDATE ai_jobs
     SET status = ?, error = ?, plan_id = COALESCE(?, plan_id),
         proposal_id = COALESCE(?, proposal_id),
         result_json = ?, updated_at = ?
     WHERE id = ? AND person_id = ?`,
  ).run(
    patch.status,
    patch.error ?? null,
    patch.planId ?? null,
    patch.proposalId ?? null,
    patch.result === undefined ? null : JSON.stringify(patch.result),
    now(),
    jobId,
    personId,
  );

  return getJob(db, personId, jobId);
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
export const appendChatMessage = (
  db: DB,
  personId: string,
  message: IChatMessage,
): number => {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(sort_index), -1) AS n FROM chat_messages WHERE person_id = ?`,
    )
    .get(personId) as { n: number };
  const result = db
    .prepare(
      `INSERT INTO chat_messages (person_id, role, parts, attached_dataset, sort_index, provider, model)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      personId,
      message.role,
      encodeParts(message),
      message.attachedDataset ? JSON.stringify(message.attachedDataset) : null,
      row.n + 1,
      typeof message.provider === 'string'
        ? message.provider.slice(0, 20)
        : null,
      typeof message.model === 'string' ? message.model.slice(0, 100) : null,
    );

  return Number(result.lastInsertRowid);
};

export const updateChatMessage = (
  db: DB,
  personId: string,
  messageId: number,
  message: IChatMessage,
): void => {
  db.prepare(
    `UPDATE chat_messages
     SET role = ?, parts = ?, attached_dataset = ?, provider = ?, model = ?
     WHERE id = ? AND person_id = ?`,
  ).run(
    message.role,
    encodeParts(message),
    message.attachedDataset ? JSON.stringify(message.attachedDataset) : null,
    typeof message.provider === 'string' ? message.provider.slice(0, 20) : null,
    typeof message.model === 'string' ? message.model.slice(0, 100) : null,
    messageId,
    personId,
  );
};

export const deleteChatMessage = (
  db: DB,
  personId: string,
  messageId: number,
): void => {
  db.prepare(`DELETE FROM chat_messages WHERE id = ? AND person_id = ?`).run(
    messageId,
    personId,
  );
};
