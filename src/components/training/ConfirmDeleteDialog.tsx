import type { ConfirmDeleteDialogProps } from './types';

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

export const ConfirmDeleteDialog = ({
  open,
  title,
  description,
  confirmLabel,
  confirmIcon,
  children,
  onOpenChange,
  onConfirm,
}: ConfirmDeleteDialogProps) => {
  const { t } = useTranslation();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async () => {
    setIsDeleting(true);
    try {
      await onConfirm();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {children}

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
              (confirmIcon ?? <Trash2 className={'mr-2 h-4 w-4'} />)
            )}
            {confirmLabel ?? t('common.delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
