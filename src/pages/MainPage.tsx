import { AnalyticsSection } from '@components/analytics/AnalyticsSection';
import { SparkChart } from '@components/charts/SparkChart';
import { LiveHomeCard } from '@components/live/LiveHomeCard';
import { PageContainer } from '@components/PageContainer';
import { TodayPanel } from '@components/TodayPanel';
import { PageHeader } from '@components/training/PageHeader';
import { useDataSet } from '@contexts/useDataSet';
import { useTranslation } from 'react-i18next';

export const MainPage = () => {
  const { t } = useTranslation();
  const { dataSet } = useDataSet();

  return (
    <PageContainer className={'space-y-4 p-4 lg:space-y-8 lg:p-6'}>
      {/* Page header */}
      <PageHeader
        description={t('dashboard.description')}
        title={t('dashboard.title')}
      />

      {/* Live workout: start / resume */}
      <LiveHomeCard />

      {/* Spark charts */}
      <div
        className={'grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:gap-8'}
      >
        <SparkChart data={dataSet} value={'weight'} />

        <SparkChart data={dataSet} value={'kcal'} />
      </div>

      {/* Today */}
      <TodayPanel />

      {/* Code-computed stats */}
      <AnalyticsSection />
    </PageContainer>
  );
};
