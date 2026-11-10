import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

export const TermsPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className={'mx-auto w-full max-w-3xl p-4 lg:p-6'}>
      <Card>
        <CardHeader>
          <CardTitle className={'text-2xl'}>{t('legal.terms.title')}</CardTitle>

          <p className={'text-sm text-muted-foreground'}>
            {t('legal.terms.description')}
          </p>
        </CardHeader>

        <CardContent className={'space-y-6'}>
          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.acceptance.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.acceptance.content')}
            </p>
          </section>

          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.healthDisclaimer.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.healthDisclaimer.content')}
            </p>
          </section>

          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.userResponsibilities.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.userResponsibilities.content')}
            </p>
          </section>

          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.intellectualProperty.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.intellectualProperty.content')}
            </p>
          </section>

          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.limitation.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.limitation.content')}
            </p>
          </section>

          <section>
            <h2 className={'mb-2 text-lg font-semibold'}>
              {t('legal.terms.sections.changes.title')}
            </h2>
            <p className={'whitespace-pre-line text-sm text-muted-foreground'}>
              {t('legal.terms.sections.changes.content')}
            </p>
          </section>

          <div className={'border-t pt-4'}>
            <button
              className={'text-primary hover:underline cursor-pointer'}
              onClick={() => navigate(-1)}
              type={'button'}
            >
              <ArrowLeft className={'mr-1 inline size-4'} />
              {t('legal.backToSettings')}
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
