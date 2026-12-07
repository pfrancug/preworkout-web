import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LEGAL_CONTACT_EMAIL } from './legal';
import { LegalLayout, LegalSection } from './LegalLayout';

export const SupportPage = () => {
  const { t } = useTranslation();
  const mailto = `mailto:${LEGAL_CONTACT_EMAIL}`;

  return (
    <LegalLayout title={t('legal.support.title')}>
      <h1 className={'text-3xl font-semibold tracking-tight text-foreground'}>
        {t('legal.support.title')}
      </h1>
      <p>
        {t('legal.support.introBeforeEmail')}{' '}
        <a
          className={'text-foreground underline underline-offset-4'}
          href={mailto}
        >
          {LEGAL_CONTACT_EMAIL}
        </a>
        {t('legal.support.introAfterEmail')}
      </p>
      <LegalSection title={t('legal.support.accountTitle')}>
        <p>{t('legal.support.accountBody')}</p>
      </LegalSection>
      <LegalSection title={t('legal.support.deleteTitle')}>
        <p>
          {t('legal.support.deleteBeforeLink')}{' '}
          <Link to={'/privacy'}>{t('legal.support.privacyLink')}</Link>
          {t('legal.support.deleteAfterLink')}
        </p>
      </LegalSection>
    </LegalLayout>
  );
};
