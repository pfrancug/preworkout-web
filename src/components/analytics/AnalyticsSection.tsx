import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { Skeleton } from '@components/ui/skeleton';
import { useAnalyticsSummary } from '@hooks/useAnalyticsSummary';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ExerciseProgressCard } from './ExerciseProgressCard';
import { SummaryCards } from './SummaryCards';

const RANGES = [7, 28, 90] as const;

/** Dashboard stats for the last 7 / 28 / 90 days (all numbers from the server). */
export const AnalyticsSection = () => {
  const { t } = useTranslation();
  const [days, setDays] = useState<number>(28);
  const { summary, loading } = useAnalyticsSummary(days);

  return (
    <section className={'space-y-4'}>
      <div className={'flex items-center justify-between gap-2'}>
        <h2 className={'text-lg font-semibold'}>
          {t('dashboard.analytics.title')}
        </h2>

        <Select onValueChange={(v) => setDays(Number(v))} value={String(days)}>
          <SelectTrigger
            aria-label={t('dashboard.analytics.range')}
            className={'h-8 w-36'}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            {RANGES.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {t('dashboard.analytics.lastDays', { days: d })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading && <Skeleton className={'h-48 w-full'} />}

      {!loading && !summary && (
        <p className={'text-sm text-destructive'}>
          {t('dashboard.analytics.error')}
        </p>
      )}

      {summary && (
        <>
          <SummaryCards summary={summary} />
          <ExerciseProgressCard summary={summary} />
        </>
      )}
    </section>
  );
};
