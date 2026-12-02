import { AiDisabledBanner } from '@components/AiDisabledBanner';
import { PageContainer } from '@components/PageContainer';
import { ReportGenerator } from '@components/reports/ReportGenerator';
import { ReportItem } from '@components/reports/ReportItem';
import { Skeleton } from '@components/ui/skeleton';
import { AI_ENABLED } from '@constants/features';
import { useReports } from '@hooks/useReports';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** AI reports of the active person: evaluation, cycle summary, nutrition summary. */
export const ReportsPage = () => {
  const { t } = useTranslation();
  const { reports, loading } = useReports();
  const [lastId, setLastId] = useState<number | null>(null);

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <div className={'space-y-1'}>
        <h1 className={'text-3xl font-bold tracking-tight'}>
          {t('reports.title')}
        </h1>

        <p className={'text-muted-foreground'}>{t('reports.description')}</p>
      </div>

      {!AI_ENABLED && <AiDisabledBanner />}

      <ReportGenerator onGenerated={(r) => setLastId(r.id)} />

      <div className={'space-y-2'}>
        <h2 className={'text-lg font-semibold'}>{t('reports.saved')}</h2>

        {loading && <Skeleton className={'h-16 w-full'} />}

        {!loading && reports.length === 0 && (
          <p className={'text-sm text-muted-foreground'}>
            {t('reports.empty')}
          </p>
        )}

        {reports.map((r) => (
          <ReportItem defaultOpen={r.id === lastId} key={r.id} report={r} />
        ))}
      </div>
    </PageContainer>
  );
};
