import type { FieldProps } from './types';

/** Tiny labelled field used in dense set / target rows. */
export const Field = ({ label, children, className }: FieldProps) => (
  <label className={className ?? 'flex w-16 flex-col gap-0.5'}>
    <span className={'text-[10px] text-muted-foreground uppercase'}>
      {label}
    </span>
    {children}
  </label>
);
