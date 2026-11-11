import type { DraftStatusProps } from './types';

import { Button } from '@components/ui/button';
import { Eraser, FilePen } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';

/** "Draft restored · saved 14:05" + "Clear draft" (with confirm). */
export const DraftStatus = ({
  savedAt,
  restored,
  isNew,
  onClear,
}: DraftStatusProps) => {
  const { t, i18n } = useTranslation();
  const [confirm, setConfirm] = useState(false);

  if (!savedAt) {
    return null;
  }
  const time = new Date(savedAt).toLocaleTimeString(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      aria-live={'polite'}
      className={
        'flex flex-wrap items-center gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground'
      }
    >
      <FilePen className={'h-3.5 w-3.5 text-primary'} />

      <span>
        {restored
          ? t('training.drafts.restored', { time })
          : t('training.drafts.saved', { time })}
      </span>

      <Button
        className={'ml-auto h-7 px-2 text-xs'}
        onClick={() => setConfirm(true)}
        size={'sm'}
        variant={'ghost'}
      >
        <Eraser className={'mr-1 h-3.5 w-3.5'} />
        {t('training.drafts.clear')}
      </Button>

      <ConfirmDeleteDialog
        confirmLabel={t('training.drafts.clear')}
        onOpenChange={setConfirm}
        open={confirm}
        title={t('training.drafts.clearTitle')}
        description={
          isNew
            ? t('training.drafts.clearNew')
            : t('training.drafts.clearExisting')
        }
        onConfirm={async () => {
          onClear();
          setConfirm(false);
        }}
      />
    </div>
  );
};
