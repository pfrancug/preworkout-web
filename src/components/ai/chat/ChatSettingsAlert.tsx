import type { ChatSettingsAlertProps } from '@components/ai/chat/types';

import { Alert, AlertDescription, AlertTitle } from '@components/ui/alert';
import { Button } from '@components/ui/button';
import { Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const ChatSettingsAlert = ({
  onGoToSettings,
}: ChatSettingsAlertProps) => {
  const { t } = useTranslation();

  return (
    <Alert className={'max-w-sm'}>
      <Settings className={'h-4 w-4'} />

      <AlertTitle>{t('chat.settingsAlert.title')}</AlertTitle>

      <AlertDescription>{t('chat.settingsAlert.description')}</AlertDescription>

      <div className={'col-start-2 mt-3'}>
        <Button onClick={onGoToSettings} size={'sm'}>
          {t('chat.settingsAlert.goToSettings')}
        </Button>
      </div>
    </Alert>
  );
};
