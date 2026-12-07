/** SQL for AI plan proposals and applying the accepted changes as a new plan version. */
import type {
  IPlanChange,
  IPlanProposal,
  ITrainingPlan,
  ITrainingPlanInput,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';
import type { Client } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import { planInputSchema } from '../../shared/training.ts';
import { queryAll, queryOne, runSql, withWriteTx } from '../sql.ts';
import { getPlan, updatePlanTx } from './plans.ts';
import { now } from './util.ts';

interface ProposalRow {
  id: number;
  plan_id: string;
  plan_updated_at: string;
  provider: string;
  model: string;
  instructions: string;
  summary: string;
  changes: string;
  dropped: string;
  status: IPlanProposal['status'];
  accepted: string | null;
  created_at: string;
  decided_at: string | null;
}

const toProposal = (r: ProposalRow): IPlanProposal => ({
  id: r.id,
  planId: r.plan_id,
  planUpdatedAt: r.plan_updated_at,
  provider: r.provider,
  model: r.model,
  instructions: r.instructions,
  summary: r.summary,
  changes: JSON.parse(r.changes) as IPlanChange[],
  dropped: JSON.parse(r.dropped) as IPlanProposal['dropped'],
  status: r.status,
  accepted: r.accepted ? (JSON.parse(r.accepted) as number[]) : null,
  createdAt: r.created_at,
  decidedAt: r.decided_at,
});

export const listProposals = async (
  client: Executor,
  personId: string,
  planId: string,
): Promise<IPlanProposal[]> =>
  (
    await queryAll<ProposalRow>(
      client,
      `SELECT * FROM plan_proposals WHERE person_id = ? AND plan_id = ?
         ORDER BY created_at DESC, id DESC`,
      [personId, planId],
    )
  ).map(toProposal);

export const getProposal = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<IPlanProposal | null> => {
  const row = await queryOne<ProposalRow>(
    client,
    'SELECT * FROM plan_proposals WHERE id = ? AND person_id = ?',
    [id, personId],
  );

  return row ? toProposal(row) : null;
};

export const saveProposal = async (
  client: Executor,
  personId: string,
  plan: ITrainingPlan,
  input: {
    provider: string;
    model: string;
    lang: string;
    instructions: string;
    summary: string;
    changes: IPlanChange[];
    dropped: IPlanProposal['dropped'];
  },
): Promise<IPlanProposal> => {
  const { lastInsertRowid } = await runSql(
    client,
    `INSERT INTO plan_proposals (person_id, plan_id, plan_updated_at, provider, model, lang,
         instructions, summary, changes, dropped)
       VALUES (@personId, @planId, @planUpdatedAt, @provider, @model, @lang, @instructions,
         @summary, @changes, @dropped)`,
    {
      personId,
      planId: plan.id,
      planUpdatedAt: plan.updatedAt,
      ...input,
      changes: JSON.stringify(input.changes),
      dropped: JSON.stringify(input.dropped),
    },
  );

  return (await getProposal(
    client,
    personId,
    Number(lastInsertRowid),
  )) as IPlanProposal;
};

/** Plan input with the selected changes applied (ids of untouched items kept). */
export const applyChanges = (
  plan: ITrainingPlan,
  changes: IPlanChange[],
): ITrainingPlanInput => {
  const days = plan.days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e) => ({ ...e })),
  }));
  for (const c of changes) {
    const day = days.find((d) => d.id === c.dayId);
    if (!day) {
      continue;
    }
    const patch = Object.fromEntries(c.fields.map((f) => [f.field, f.after]));
    if (c.op === 'add' && c.newExerciseId) {
      day.exercises.push({
        id: randomUUID(),
        exerciseId: c.newExerciseId,
        variant: null,
        targetSets: null,
        targetRepsMin: null,
        targetRepsMax: null,
        targetHoldMin: null,
        targetHoldMax: null,
        targetWeightKg: null,
        targetRpe: null,
        restSeconds: null,
        progressionTarget: '',
        notes: '',
        ...patch,
      });
      continue;
    }
    const index = day.exercises.findIndex((e) => e.id === c.planExerciseId);
    if (index < 0) {
      continue;
    }
    if (c.op === 'remove') {
      day.exercises.splice(index, 1);
    } else {
      day.exercises[index] = {
        ...day.exercises[index],
        ...(c.op === 'replace' && c.newExerciseId
          ? { exerciseId: c.newExerciseId, variant: null }
          : {}),
        ...patch,
      };
    }
  }

  return planInputSchema.parse({
    name: plan.name,
    goal: plan.goal,
    notes: plan.notes,
    startDate: plan.startDate,
    endDate: plan.endDate,
    weeks: plan.weeks,
    isActive: plan.isActive,
    days,
  });
};

export type DecideResult =
  | { ok: true; proposal: IPlanProposal; plan: ITrainingPlan | null }
  | { ok: false; status: 404 | 409; error: string };

/** Accept (selected indexes, default all) or reject a pending proposal. */
export const decideProposal = async (
  client: Client,
  personId: string,
  id: number,
  decision: { accept: boolean; indexes?: number[] },
): Promise<DecideResult> => {
  const proposal = await getProposal(client, personId, id);
  if (!proposal) {
    return { ok: false, status: 404, error: 'Proposal not found' };
  }
  if (proposal.status !== 'pending') {
    return { ok: false, status: 409, error: 'Proposal already decided' };
  }
  const markSql = `UPDATE plan_proposals SET status = ?, accepted = ?, plan_before = ?, decided_at = ?
     WHERE id = ?`;
  if (!decision.accept) {
    await runSql(client, markSql, ['rejected', null, null, now(), id]);

    return {
      ok: true,
      proposal: (await getProposal(client, personId, id)) as IPlanProposal,
      plan: null,
    };
  }
  const plan = await getPlan(client, personId, proposal.planId);
  if (!plan) {
    return { ok: false, status: 404, error: 'Plan not found' };
  }
  if (plan.updatedAt !== proposal.planUpdatedAt) {
    return {
      ok: false,
      status: 409,
      error: 'The plan was edited after this proposal; generate a new one.',
    };
  }
  const indexes = (
    decision.indexes ?? proposal.changes.map((_, i) => i)
  ).filter((i) => i >= 0 && i < proposal.changes.length);
  const selected = indexes.map((i) => proposal.changes[i]);
  const input = applyChanges(plan, selected);
  const updated = await withWriteTx(client, async (tx) => {
    const saved = await updatePlanTx(tx, personId, plan.id, input);
    await runSql(tx, markSql, [
      'accepted',
      JSON.stringify(indexes),
      JSON.stringify(plan),
      now(),
      id,
    ]);

    return saved;
  });

  return {
    ok: true,
    proposal: (await getProposal(client, personId, id)) as IPlanProposal,
    plan: updated,
  };
};
