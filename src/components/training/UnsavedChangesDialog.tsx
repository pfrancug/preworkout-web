import type { UnsavedChangesDialogProps } from './types';

import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useTranslation } from 'react-i18next';

/** Shown when in-app navigation is blocked by unsaved editor changes. */
export const UnsavedChangesDialog = ({
  blocker,
}: UnsavedChangesDialogProps) => {
  const { t } = useTranslation();
  const open = blocker.state === 'blocked';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && blocker.state === 'blocked') {
          blocker.reset();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('training.drafts.leaveTitle')}</DialogTitle>
          <DialogDescription>
            {t('training.drafts.leaveDescription')}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button onClick={() => blocker.reset?.()} variant={'outline'}>
            {t('training.drafts.stay')}
          </Button>

          <Button onClick={() => blocker.proceed?.()}>
            {t('training.drafts.leave')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
