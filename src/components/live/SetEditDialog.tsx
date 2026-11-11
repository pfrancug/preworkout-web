import type { IExercise, IWorkoutSet } from '@lib/api';

import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SetEntry } from './SetEntry';

interface SetEditDialogProps {
  open: boolean;
  setNumber: number;
  set: IWorkoutSet;
  exercise: IExercise | undefined;
  onOpenChange: (open: boolean) => void;
  onSave: (set: IWorkoutSet) => void;
  onDelete: () => void;
}

const SetEditForm = ({
  setNumber,
  set,
  exercise,
  onSave,
  onDelete,
}: Omit<SetEditDialogProps, 'open' | 'onOpenChange'>) => {
  const { t } = useTranslation();
  const [value, setValue] = useState(set);

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t('training.live.editSet', { n: setNumber })}
        </DialogTitle>
      </DialogHeader>

      <SetEntry showRest exercise={exercise} onChange={setValue} set={value} />

      <DialogFooter className={'flex-row gap-2'}>
        <Button
          className={'h-12 flex-1 text-destructive'}
          onClick={onDelete}
          variant={'outline'}
        >
          <Trash2 className={'size-4'} />
          {t('training.live.deleteSet')}
        </Button>
        <Button className={'h-12 flex-1'} onClick={() => onSave(value)}>
          <Check className={'size-4'} />
          {t('common.save')}
        </Button>
      </DialogFooter>
    </>
  );
};

/** Edit or delete a logged set (same big controls as the entry). */
export const SetEditDialog = ({
  open,
  onOpenChange,
  ...form
}: SetEditDialogProps) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent
      className={'max-h-[90dvh] overflow-y-auto sm:max-w-md'}
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {open && <SetEditForm {...form} />}
    </DialogContent>
  </Dialog>
);
