import type { ModelTagsProps } from './types';

/** Model / component names as small tags on one line (full list in the tooltip). */
export const ModelTags = ({ models }: ModelTagsProps) => (
  <div
    className={'flex min-w-0 flex-nowrap gap-1 overflow-hidden'}
    title={models.join(', ')}
  >
    {models.map((m) => (
      <span
        key={m}
        className={
          'max-w-44 shrink-0 truncate rounded border bg-muted/50 px-1.5 text-[0.68rem] leading-5 text-muted-foreground'
        }
      >
        {m}
      </span>
    ))}
  </div>
);
