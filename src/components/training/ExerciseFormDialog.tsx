import type { ExerciseFormDialogProps } from './types';
import type {
  ExerciseCategory,
  ExerciseDifficulty,
  ExerciseMeasurement,
  ExerciseModality,
  IExerciseInput,
} from '@lib/api';

import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Switch } from '@components/ui/switch';
import { Textarea } from '@components/ui/textarea';
import {
  EXERCISE_CATEGORIES,
  EXERCISE_DIFFICULTIES,
  EXERCISE_MEASUREMENTS,
  EXERCISE_MODALITIES,
} from '@constants/training';
import { createExercise, updateExercise } from '@lib/api';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { OptionSelect } from './OptionSelect';

const toForm = (e: ExerciseFormDialogProps['exercise']): IExerciseInput => ({
  name: e?.name ?? '',
  modality: e?.modality ?? 'calisthenics',
  category: e?.category ?? 'push',
  muscles: e?.muscles ?? [],
  musclesPrimary: e?.musclesPrimary ?? [],
  equipment: e?.equipment ?? [],
  family: e?.family ?? null,
  difficulty: e?.difficulty ?? null,
  measurement: e?.measurement ?? 'reps',
  description: e?.description ?? '',
  variants: e?.variants ?? [],
  prevExerciseId: e?.prevExerciseId ?? null,
  nextExerciseId: e?.nextExerciseId ?? null,
  archived: e?.archived ?? false,
});

const splitList = (value: string, separator: RegExp) =>
  value
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);

/** Create a custom exercise or edit any library exercise. */
export const ExerciseFormDialog = ({
  open,
  exercise,
  exercises,
  onOpenChange,
  onSaved,
}: ExerciseFormDialogProps) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<IExerciseInput>(() => toForm(exercise));
  const [muscles, setMuscles] = useState(form.muscles.join(', '));
  const [musclesPrimary, setMusclesPrimary] = useState(
    form.musclesPrimary.join(', '),
  );
  const [equipment, setEquipment] = useState(form.equipment.join(', '));
  const [variants, setVariants] = useState(form.variants.join('\n'));
  const [saving, setSaving] = useState(false);
  const patch = (values: Partial<IExerciseInput>) =>
    setForm({ ...form, ...values });

  const chainOptions = exercises
    .filter((e) => e.id !== exercise?.id && !e.archived)
    .map((e) => ({ value: e.id, label: e.name }));
  const enumOptions = (values: readonly string[], ns: string) =>
    values.map((v) => ({ value: v, label: t(`training.${ns}.${v}`) }));

  const handleSave = async () => {
    if (!form.name.trim()) {
      return;
    }
    const input: IExerciseInput = {
      ...form,
      name: form.name.trim(),
      muscles: splitList(muscles, /,/),
      musclesPrimary: splitList(musclesPrimary, /,/),
      equipment: splitList(equipment, /,/),
      variants: splitList(variants, /\n/),
    };
    for (const label of input.musclesPrimary) {
      if (
        !input.muscles.some(
          (item) => item.toLowerCase() === label.toLowerCase(),
        )
      ) {
        input.muscles.push(label);
      }
    }
    setSaving(true);
    try {
      const saved = exercise
        ? await updateExercise(exercise.id, input)
        : await createExercise(input);
      toast.success(t('training.exercises.saved'));
      onSaved(saved);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={'max-h-[90dvh] overflow-y-auto sm:max-w-2xl'}>
        <DialogHeader>
          <DialogTitle>
            {exercise
              ? t('training.exercises.edit')
              : t('training.exercises.newTitle')}
          </DialogTitle>
        </DialogHeader>

        <div className={'grid gap-4 sm:grid-cols-2'}>
          <div className={'space-y-2 sm:col-span-2'}>
            <Label htmlFor={'exercise-name'}>{t('training.fields.name')}</Label>
            <Input
              id={'exercise-name'}
              maxLength={120}
              onChange={(e) => patch({ name: e.target.value })}
              value={form.name}
            />
          </div>

          <OptionSelect
            label={t('training.fields.category')}
            onChange={(v) => v && patch({ category: v as ExerciseCategory })}
            options={enumOptions(EXERCISE_CATEGORIES, 'categories')}
            value={form.category}
          />

          <OptionSelect
            label={t('training.fields.difficulty')}
            noneLabel={t('training.fields.none')}
            options={enumOptions(EXERCISE_DIFFICULTIES, 'difficulty')}
            value={form.difficulty}
            onChange={(v) =>
              patch({ difficulty: v as ExerciseDifficulty | null })
            }
          />

          <OptionSelect
            label={t('training.fields.measurement')}
            options={enumOptions(EXERCISE_MEASUREMENTS, 'measurement')}
            value={form.measurement}
            onChange={(v) =>
              v && patch({ measurement: v as ExerciseMeasurement })
            }
          />

          <OptionSelect
            label={t('training.fields.modality')}
            onChange={(v) => v && patch({ modality: v as ExerciseModality })}
            options={enumOptions(EXERCISE_MODALITIES, 'modality')}
            value={form.modality}
          />

          <div className={'space-y-2'}>
            <Label htmlFor={'exercise-muscles'}>
              {t('training.fields.muscles')}
            </Label>
            <Input
              id={'exercise-muscles'}
              onChange={(e) => setMuscles(e.target.value)}
              placeholder={t('training.exercises.commaHint')}
              value={muscles}
            />
          </div>

          <div className={'space-y-2'}>
            <Label htmlFor={'exercise-muscles-primary'}>
              {t('training.fields.musclesPrimary')}
            </Label>
            <Input
              id={'exercise-muscles-primary'}
              onChange={(e) => setMusclesPrimary(e.target.value)}
              placeholder={t('training.exercises.commaHint')}
              value={musclesPrimary}
            />
            <p className={'text-xs text-muted-foreground'}>
              {t('training.fields.musclesPrimaryHint')}
            </p>
          </div>

          <div className={'space-y-2'}>
            <Label htmlFor={'exercise-equipment'}>
              {t('training.fields.equipment')}
            </Label>
            <Input
              id={'exercise-equipment'}
              onChange={(e) => setEquipment(e.target.value)}
              placeholder={t('training.exercises.commaHint')}
              value={equipment}
            />
          </div>

          <OptionSelect
            label={t('training.fields.prev')}
            noneLabel={t('training.fields.none')}
            onChange={(v) => patch({ prevExerciseId: v })}
            options={chainOptions}
            value={form.prevExerciseId}
          />

          <OptionSelect
            label={t('training.fields.next')}
            noneLabel={t('training.fields.none')}
            onChange={(v) => patch({ nextExerciseId: v })}
            options={chainOptions}
            value={form.nextExerciseId}
          />

          <div className={'space-y-2 sm:col-span-2'}>
            <Label htmlFor={'exercise-description'}>
              {t('training.fields.description')}
            </Label>
            <Textarea
              id={'exercise-description'}
              maxLength={2000}
              onChange={(e) => patch({ description: e.target.value })}
              rows={3}
              value={form.description}
            />
          </div>

          <div className={'space-y-2 sm:col-span-2'}>
            <Label htmlFor={'exercise-variants'}>
              {t('training.fields.variants')}
            </Label>
            <Textarea
              id={'exercise-variants'}
              onChange={(e) => setVariants(e.target.value)}
              placeholder={t('training.exercises.variantsHint')}
              rows={3}
              value={variants}
            />
          </div>

          <label className={'flex items-center gap-2 text-sm'}>
            <Switch
              checked={form.archived}
              onCheckedChange={(archived) => patch({ archived })}
            />
            {t('training.exercises.archived')}
          </label>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant={'outline'}>
            {t('common.cancel')}
          </Button>

          <Button disabled={saving || !form.name.trim()} onClick={handleSave}>
            {saving && <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />}
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
