import type { GoalField, NutritionGoalFormProps } from './types';

import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { useActivePerson } from '@contexts/useActivePerson';
import { saveNutritionGoal } from '@lib/api';
import { parseGoalValue, suggestMacros } from '@lib/goals';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const FIELDS: GoalField[] = ['kcal', 'protein', 'fat', 'carbs'];

const toText = (v: number | null | undefined) =>
  v === null || v === undefined ? '' : String(v);

export const NutritionGoalForm = ({
  initial,
  presets,
  weightKg,
}: NutritionGoalFormProps) => {
  const { t } = useTranslation();
  const { activePersonId } = useActivePerson();
  const [values, setValues] = useState<Record<GoalField, string>>({
    kcal: toText(initial?.kcal),
    protein: toText(initial?.protein),
    fat: toText(initial?.fat),
    carbs: toText(initial?.carbs),
  });
  const [saving, setSaving] = useState(false);

  const set = (field: GoalField, value: string) =>
    setValues((prev) => ({ ...prev, [field]: value }));

  const kcal = parseGoalValue(values.kcal);

  const fillMacros = () => {
    if (!kcal) {
      return;
    }
    const macros = suggestMacros(kcal, weightKg);
    setValues((prev) => ({
      ...prev,
      protein: toText(macros.protein),
      fat: toText(macros.fat),
      carbs: toText(macros.carbs),
    }));
  };

  const save = async (clear: boolean) => {
    setSaving(true);
    try {
      await saveNutritionGoal(activePersonId, {
        kcal: clear ? null : kcal,
        protein: clear ? null : parseGoalValue(values.protein),
        fat: clear ? null : parseGoalValue(values.fat),
        carbs: clear ? null : parseGoalValue(values.carbs),
      });
      toast.success(
        t(clear ? 'calculator.goal.cleared' : 'calculator.goal.saved'),
      );
    } catch {
      toast.error(t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={'space-y-4'}>
      <div className={'flex flex-wrap gap-2'}>
        {presets.map((p) => (
          <Button
            key={p.label}
            onClick={() => set('kcal', String(p.kcal))}
            size={'sm'}
            type={'button'}
            variant={'outline'}
          >
            {`${p.label}: ${p.kcal.toLocaleString()}`}
          </Button>
        ))}
      </div>

      <div className={'grid grid-cols-2 gap-3 sm:grid-cols-4'}>
        {FIELDS.map((field) => (
          <div className={'space-y-1'} key={field}>
            <Label htmlFor={`goal-${field}`}>
              {t(`calculator.goal.${field}`)}
            </Label>

            <Input
              id={`goal-${field}`}
              inputMode={'numeric'}
              min={0}
              onChange={(e) => set(field, e.target.value)}
              type={'number'}
              value={values[field]}
            />
          </div>
        ))}
      </div>

      <p className={'text-xs text-muted-foreground'}>
        {t('calculator.goal.tolerance')}
      </p>

      <div className={'flex flex-wrap gap-2'}>
        <Button
          disabled={!kcal}
          onClick={fillMacros}
          type={'button'}
          variant={'secondary'}
        >
          {t('calculator.goal.suggestMacros', { weight: weightKg })}
        </Button>

        <Button
          disabled={saving || !kcal}
          onClick={() => void save(false)}
          type={'button'}
        >
          {t('calculator.goal.save')}
        </Button>

        {initial && (
          <Button
            disabled={saving}
            onClick={() => void save(true)}
            type={'button'}
            variant={'ghost'}
          >
            {t('calculator.goal.clear')}
          </Button>
        )}
      </div>
    </div>
  );
};
