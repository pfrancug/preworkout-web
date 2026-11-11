import type { InfoLineProps } from './types';

/** Label on the left, value on the right (one line, truncated). */
export const InfoLine = ({ label, value }: InfoLineProps) => (
  <div className={'flex items-baseline justify-between gap-3 text-sm'}>
    <span className={'text-muted-foreground'}>{label}</span>

    <span
      className={'truncate text-right font-medium tabular-nums'}
      title={value}
    >
      {value}
    </span>
  </div>
);
