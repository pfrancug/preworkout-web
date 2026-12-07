import type { WorkoutSessionFieldsProps } from './types';

import { Badge } from '@components/ui/badge';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { Textarea } from '@components/ui/textarea';
import { getActivityCategoryDisplayName } from '@constants/activities';
import { NONE_VALUE } from '@constants/training';
import { ClipboardList } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { NumberField } from './NumberField';
import { TermTooltip } from './TermTooltip';

/** Session-level fields of a workout: date, title, activity, duration, RPE. */
export const WorkoutSessionFields = ({
  value,
  categories,
  planLabel,
  onChange,
}: WorkoutSessionFieldsProps) => {
  const { t } = useTranslation();
  const patch = (values: Partial<typeof value>) =>
    onChange({ ...value, ...values });
  const visible = categories.filter(
    (c) => !c.archived || c.id === value.categoryId,
  );

  return (
    <div className={'space-y-4'}>
      {planLabel && (
        <Badge className={'gap-1'} variant={'secondary'}>
          <ClipboardList className={'h-3.5 w-3.5'} />
          {`${t('training.workouts.planDay')}: ${planLabel}`}
        </Badge>
      )}

      <div className={'grid gap-4 sm:grid-cols-2 lg:grid-cols-4'}>
        <div className={'space-y-2'}>
          <Label htmlFor={'workout-date'}>{t('training.fields.date')}</Label>
          <Input
            id={'workout-date'}
            onChange={(e) => e.target.value && patch({ date: e.target.value })}
            type={'date'}
            value={value.date}
          />
        </div>

        <div className={'space-y-2 lg:col-span-3'}>
          <Label htmlFor={'workout-title'}>{t('training.fields.title')}</Label>
          <Input
            id={'workout-title'}
            maxLength={120}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder={t('training.workouts.untitled')}
            value={value.title}
          />
        </div>

        <div className={'space-y-2'}>
          <Label>{t('training.fields.activity')}</Label>
          <Select
            value={value.categoryId ?? NONE_VALUE}
            onValueChange={(v) =>
              patch({ categoryId: v === NONE_VALUE ? null : v })
            }
          >
            <SelectTrigger aria-label={t('training.fields.activity')}>
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value={NONE_VALUE}>
                {t('training.workouts.noCategory')}
              </SelectItem>

              {visible.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {getActivityCategoryDisplayName(c.name, t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className={'space-y-2'}>
          <Label>{t('training.fields.duration')}</Label>
          <NumberField
            integer
            ariaLabel={t('training.fields.duration')}
            className={'h-9'}
            onChange={(durationMin) => patch({ durationMin })}
            value={value.durationMin}
          />
        </div>

        <div className={'space-y-2'}>
          <Label>
            <TermTooltip term={'rpe'}>{t('training.fields.rpe')}</TermTooltip>
          </Label>
          <NumberField
            ariaLabel={t('training.fields.rpe')}
            className={'h-9'}
            step={'0.5'}
            value={value.rpe}
            onChange={(rpe) =>
              patch({ rpe: rpe === null ? null : Math.min(rpe, 10) })
            }
          />
        </div>
      </div>

      <div className={'space-y-2'}>
        <Label htmlFor={'workout-notes'}>{t('training.fields.notes')}</Label>
        <Textarea
          id={'workout-notes'}
          maxLength={4000}
          onChange={(e) => patch({ notes: e.target.value })}
          rows={2}
          value={value.notes}
        />
      </div>
    </div>
  );
};
