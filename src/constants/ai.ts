// AI enums shared with the local API (single source of truth: shared/ai.ts)
export { AI_PROVIDERS, AI_TASKS, REPORT_TYPES } from '../../shared/ai';

/** Range choices of a new report; `0` = the active plan's cycle (cycle summary default). */
export const REPORT_RANGE_DAYS = [0, 7, 14, 28, 90] as const;
