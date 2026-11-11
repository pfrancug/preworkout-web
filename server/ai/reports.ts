/** SQL for saved AI reports (`ai_reports`). */
import type {
  AiProvider,
  IAiReport,
  IAiReportSummary,
  ReportType,
} from '../../shared/ai.ts';
import type { DB } from '../db.ts';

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

export const listReports = (db: DB, personId: string): IAiReportSummary[] =>
  (
    db
      .prepare(
        `SELECT id, type, date_from, date_to, provider, model, lang, created_at
         FROM ai_reports WHERE person_id = ? ORDER BY created_at DESC, id DESC`,
      )
      .all(personId) as ReportRow[]
  ).map(summary);

export const getReport = (
  db: DB,
  personId: string,
  id: number,
): IAiReport | null => {
  const row = db
    .prepare('SELECT * FROM ai_reports WHERE id = ? AND person_id = ?')
    .get(id, personId) as ReportRow | undefined;

  return row
    ? {
        ...summary(row),
        content: row.content ?? '',
        facts: JSON.parse(row.facts ?? '{}') as unknown,
      }
    : null;
};

export const saveReport = (
  db: DB,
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
): IAiReport => {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO ai_reports (person_id, type, date_from, date_to, provider, model, lang,
         focus, content, facts)
       VALUES (@personId, @type, @dateFrom, @dateTo, @provider, @model, @lang, @focus,
         @content, @facts)`,
    )
    .run({ personId, ...input, facts: JSON.stringify(input.facts) });

  return getReport(db, personId, Number(lastInsertRowid)) as IAiReport;
};

export const deleteReport = (db: DB, personId: string, id: number): boolean =>
  db
    .prepare('DELETE FROM ai_reports WHERE id = ? AND person_id = ?')
    .run(id, personId).changes > 0;
