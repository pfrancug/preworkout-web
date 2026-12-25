import { useTranslation } from 'react-i18next';

import { LEGAL_CONTACT_EMAIL } from './legal';
import { LegalLayout, LegalSection } from './LegalLayout';

export const PrivacyPage = () => {
  const { t } = useTranslation();
  const mailto = `mailto:${LEGAL_CONTACT_EMAIL}`;

  return (
    <LegalLayout title={t('legal.privacy.title')}>
      <h1 className={'text-3xl font-semibold tracking-tight text-foreground'}>
        {t('legal.privacy.title')}
      </h1>
      <p className={'text-sm text-muted-foreground'}>
        {t('legal.privacy.effective')}
      </p>
      <p>
        {t('legal.privacy.introBeforeSite')}{' '}
        <a href={'https://preworkout.fit'}>{'preworkout.fit'}</a>
        {t('legal.privacy.introAfterSite')}{' '}
        <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
        {t('legal.privacy.introAfterEmail')}
      </p>

      <LegalSection title={t('legal.privacy.appleTitle')}>
        <p>{t('legal.privacy.appleBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.dataTitle')}>
        <p>{t('legal.privacy.dataBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.storageTitle')}>
        <p>{t('legal.privacy.storageBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.healthTitle')}>
        <p>{t('legal.privacy.healthBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.diagnosticsTitle')}>
        <p>{t('legal.privacy.diagnosticsBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.noAdsTitle')}>
        <p>{t('legal.privacy.noAdsBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.mcpTitle')}>
        <p>{t('legal.privacy.mcpBody')}</p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.deleteTitle')}>
        <p>
          {t('legal.privacy.deleteBeforeEmail')}{' '}
          <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
          {t('legal.privacy.deleteAfterEmail')}
        </p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.rightsTitle')}>
        <p>
          {t('legal.privacy.rightsBeforeEmail')}{' '}
          <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
          {t('legal.privacy.rightsAfterEmail')}
        </p>
      </LegalSection>

      <LegalSection title={t('legal.privacy.changesTitle')}>
        <p>
          {t('legal.privacy.changesBeforeSite')}{' '}
          <a href={'https://preworkout.fit/privacy'}>
            {'preworkout.fit/privacy'}
          </a>
          {t('legal.privacy.changesAfterSite')}
        </p>
      </LegalSection>
    </LegalLayout>
  );
};
