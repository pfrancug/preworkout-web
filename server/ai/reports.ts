/** SQL for saved AI reports (`ai_reports`). */
import type {
  AiProvider,
  IAiReport,
  IAiReportSummary,
  ReportType,
} from '../../shared/ai.ts';
import type { Executor } from '../sql.ts';

import { queryAll, queryOne, runSql } from '../sql.ts';

interface ReportRow {
  id: number;
  type: ReportType;
  date_from: string;
  date_to: string;
  provider: AiProvider;
  model: string;
  lang: string;
  content?: string;
  facts?: string;
  created_at: string;
}

const summary = (r: ReportRow): IAiReportSummary => ({
  id: r.id,
  type: r.type,
  dateFrom: r.date_from,
  dateTo: r.date_to,
  provider: r.provider,
  model: r.model,
  lang: r.lang,
  createdAt: r.created_at,
});

export const listReports = async (
  client: Executor,
  personId: string,
): Promise<IAiReportSummary[]> =>
  (
    await queryAll<ReportRow>(
      client,
      `SELECT id, type, date_from, date_to, provider, model, lang, created_at
         FROM ai_reports WHERE person_id = ? ORDER BY created_at DESC, id DESC`,
      [personId],
    )
  ).map(summary);

export const getReport = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<IAiReport | null> => {
  const row = await queryOne<ReportRow>(
    client,
    'SELECT * FROM ai_reports WHERE id = ? AND person_id = ?',
    [id, personId],
  );

  return row
    ? {
        ...summary(row),
        content: row.content ?? '',
        facts: JSON.parse(row.facts ?? '{}') as unknown,
      }
    : null;
};

export const saveReport = async (
  client: Executor,
  personId: string,
  input: {
    type: ReportType;
    dateFrom: string;
    dateTo: string;
    provider: AiProvider;
    model: string;
    lang: string;
    focus: string;
    content: string;
    facts: unknown;
  },
): Promise<IAiReport> => {
  const { lastInsertRowid } = await runSql(
    client,
    `INSERT INTO ai_reports (person_id, type, date_from, date_to, provider, model, lang,
         focus, content, facts)
       VALUES (@personId, @type, @dateFrom, @dateTo, @provider, @model, @lang, @focus,
         @content, @facts)`,
    { personId, ...input, facts: JSON.stringify(input.facts) },
  );

  return (await getReport(
    client,
    personId,
    Number(lastInsertRowid),
  )) as IAiReport;
};

export const deleteReport = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<boolean> =>
  (
    await runSql(
      client,
      'DELETE FROM ai_reports WHERE id = ? AND person_id = ?',
      [id, personId],
    )
  ).changes > 0;
