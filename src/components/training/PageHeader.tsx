import type { PageHeaderProps } from './types';

export const PageHeader = ({
  icon,
  title,
  description,
  actions,
}: PageHeaderProps) => (
  <div className={'flex flex-wrap items-end justify-between gap-2 sm:gap-4'}>
    <div className={'min-w-0 flex-1 space-y-0.5'}>
      <div className={'flex items-center gap-2'}>
        {icon && <span className={'hidden shrink-0 sm:contents'}>{icon}</span>}
        <h1
          className={
            'truncate text-xl font-semibold tracking-tight sm:text-3xl sm:font-bold'
          }
        >
          {title}
        </h1>
      </div>

      {description && (
        <p
          className={
            'hidden text-sm text-muted-foreground sm:line-clamp-2 sm:block'
          }
        >
          {description}
        </p>
      )}
    </div>

    {actions && (
      <div className={'flex flex-wrap items-center gap-1.5 sm:gap-2'}>
        {actions}
      </div>
    )}
  </div>
);
