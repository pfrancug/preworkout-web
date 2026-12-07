import { FullCalendarView } from '@components/FullCalendarView';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { useTranslation } from 'react-i18next';

export const CalendarPage = () => {
  const { t } = useTranslation();

  return (
    <PageContainer className={'space-y-4 p-4 lg:space-y-8 lg:p-6'}>
      <PageHeader
        description={t('calendar.description')}
        title={t('calendar.title')}
      />

      <FullCalendarView />
    </PageContainer>
  );
};
