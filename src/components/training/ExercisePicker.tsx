import type { ExercisePickerProps } from './types';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useExercises } from '@hooks/useExercises';
import { useTranslation } from 'react-i18next';

import { ExerciseList } from './ExerciseList';

/** Dialog to pick an exercise from the library (search, filters, progressions). */
export const ExercisePicker = ({
  open,
  onOpenChange,
  onSelect,
}: ExercisePickerProps) => {
  const { t } = useTranslation();
  const { exercises, byId } = useExercises();

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={'flex h-[80dvh] flex-col sm:max-w-2xl'}>
        <DialogHeader>
          <DialogTitle>{t('training.picker.title')}</DialogTitle>
        </DialogHeader>

        <ExerciseList
          byId={byId}
          className={'flex-1'}
          exercises={exercises}
          onSelect={(exercise) => {
            onSelect(exercise);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};
