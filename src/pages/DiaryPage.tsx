import { DataTable } from '@components/dataTable/DataTable';
import { PageContainer } from '@components/PageContainer';
import { Button } from '@components/ui/button';
import { useDataSet } from '@contexts/useDataSet';
import { getColumns } from '@data/columns';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export const DiaryPage = () => {
  const { t } = useTranslation();
  const { dataSet, setDataSet, dirty, saving, save } = useDataSet();

  const columns = useMemo(() => getColumns(t), [t]);

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'} width={'narrow'}>
      <div className={'space-y-1'}>
        <h1 className={'text-3xl font-bold tracking-tight'}>
          {t('diary.title')}
        </h1>

        <p className={'text-muted-foreground'}>{t('diary.description')}</p>
      </div>

      {dirty && (
        <div className={'flex items-center justify-between gap-3'}>
          <p className={'text-sm text-muted-foreground'}>
            {t('diary.unsaved')}
          </p>
          <Button disabled={saving} onClick={() => void save()} size={'sm'}>
            {saving ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      )}

      <div className={'w-full'}>
        <DataTable
          columns={columns}
          dataSet={dataSet}
          setDataSet={setDataSet}
        />
      </div>
    </PageContainer>
  );
};
