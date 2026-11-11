import type { PipelineStepStatus } from '@lib/api';

/** Tailwind classes per state (dot, text, row accent). */
export const TONE: Record<
  PipelineStepStatus,
  { dot: string; text: string; chip: string }
> = {
  ok: {
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    chip: 'border-emerald-500/40 bg-emerald-500/10',
  },
  warn: {
    dot: 'bg-amber-400',
    text: 'text-amber-600 dark:text-amber-400',
    chip: 'border-amber-400/40 bg-amber-400/10',
  },
  error: {
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    chip: 'border-rose-500/40 bg-rose-500/10',
  },
  idle: {
    dot: 'bg-zinc-500',
    text: 'text-muted-foreground',
    chip: 'border-zinc-500/30 bg-zinc-500/10',
  },
};
