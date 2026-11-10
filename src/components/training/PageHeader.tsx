import type { PageHeaderProps } from './types';

export const PageHeader = ({
  icon,
  title,
  description,
  actions,
}: PageHeaderProps) => (
  <div className={'flex flex-wrap items-end justify-between gap-4'}>
    <div className={'space-y-1'}>
      <div className={'flex items-center gap-2'}>
        {icon}
        <h1 className={'text-3xl font-bold tracking-tight'}>{title}</h1>
      </div>

      {description && <p className={'text-muted-foreground'}>{description}</p>}
    </div>

    {actions && <div className={'flex flex-wrap gap-2'}>{actions}</div>}
  </div>
);
