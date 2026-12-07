import type { PipelineStepStatus } from '@lib/api';

/** Tailwind classes per state (dot, text, row accent). */
export const TONE: Record<
  PipelineStepStatus,
  { dot: string; text: string; chip: string }
> = {
  ok: {
    dot: 'bg-success',
    text: 'text-success',
    chip: 'border-success/40 bg-success/10',
  },
  warn: {
    dot: 'bg-warning',
    text: 'text-warning',
    chip: 'border-warning/40 bg-warning/10',
  },
  error: {
    dot: 'bg-destructive',
    text: 'text-destructive',
    chip: 'border-destructive/40 bg-destructive/10',
  },
  idle: {
    dot: 'bg-dim',
    text: 'text-muted-foreground',
    chip: 'border-border bg-muted',
  },
};
