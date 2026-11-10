// Training enums shared with the local API (single source of truth: shared/training.ts)
export {
  ASSISTANCE_TYPES,
  EXERCISE_CATEGORIES,
  EXERCISE_DIFFICULTIES,
  EXERCISE_MEASUREMENTS,
  EXERCISE_MODALITIES,
} from '../../shared/training';

/** Select value meaning "no value" (Radix Select does not allow empty strings). */
export const NONE_VALUE = '__none__';

export const DIFFICULTY_BADGE_CLASS: Record<string, string> = {
  beginner: 'border-emerald-500/40 text-emerald-500',
  intermediate: 'border-sky-500/40 text-sky-500',
  advanced: 'border-amber-500/40 text-amber-500',
  elite: 'border-rose-500/40 text-rose-500',
};
