import type { DeletePersonDialogProps } from './types';

import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Confirmation before deleting a person together with all their data. */
export const DeletePersonDialog = ({
  person,
  onOpenChange,
  onConfirm,
}: DeletePersonDialogProps) => {
  const { t } = useTranslation();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async () => {
    if (!person) {
      return;
    }
    setIsDeleting(true);
    try {
      await onConfirm(person);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={!!person}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('admin.delete.title', {
              name: person?.name || t('nav.anonymous'),
            })}
          </DialogTitle>

          <DialogDescription>{t('admin.delete.description')}</DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant={'outline'}>
            {t('common.cancel')}
          </Button>

          <Button
            disabled={isDeleting}
            onClick={handleConfirm}
            variant={'destructive'}
          >
            {isDeleting ? (
              <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
            ) : (
              <Trash2 className={'mr-2 h-4 w-4'} />
            )}
            {t('admin.delete.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
