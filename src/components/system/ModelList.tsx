import type { SystemSectionProps } from './types';

import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

import { modelRows } from './modelRows';
import { ModelTags } from './ModelTags';
import { TONE } from './tone';

/** Configured, active and installed models with their state. */
export const ModelList = ({ status }: SystemSectionProps) => {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('system.models.title')}</CardTitle>
      </CardHeader>

      <CardContent className={'space-y-0.5'}>
        {modelRows(status, t).map((row) => (
          <div
            key={row.name}
            className={
              'grid grid-cols-[14px_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-1.5 md:grid-cols-[14px_220px_minmax(0,180px)_minmax(0,1fr)]'
            }
          >
            <span className={cn('h-2 w-2 rounded-full', TONE[row.tone].dot)} />

            <span className={'truncate text-sm font-medium'} title={row.name}>
              {row.name}
            </span>

            <div className={'col-start-2 md:col-start-auto'}>
              <ModelTags models={row.roles} />
            </div>

            <span
              title={row.detail}
              className={
                'col-start-2 truncate text-xs text-muted-foreground md:col-start-auto'
              }
            >
              {row.detail}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};
