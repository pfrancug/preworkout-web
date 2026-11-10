import { Card, CardContent } from '@components/ui/card';
import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Placeholder until people management lands (todo.md section 7). */
export const AdminPage = () => {
  const { t } = useTranslation();

  return (
    <div
      className={
        'mx-auto w-full max-w-6xl flex flex-1 flex-col gap-4 p-4 lg:gap-8 lg:p-6'
      }
    >
      <div className={'space-y-1'}>
        <div className={'flex items-center gap-2'}>
          <ShieldCheck className={'h-8 w-8 text-primary'} />

          <h1 className={'text-3xl font-bold tracking-tight'}>
            {t('admin.title')}
          </h1>
        </div>

        <p className={'text-muted-foreground'}>{t('admin.description')}</p>
      </div>

      <Card>
        <CardContent>
          <p className={'text-sm text-muted-foreground py-4'}>
            {t('admin.placeholder')}
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
