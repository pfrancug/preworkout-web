import type { PlanFieldsProps } from './types';

import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Textarea } from '@components/ui/textarea';
import { useTranslation } from 'react-i18next';

import { NumberField } from './NumberField';

/** Plan-level fields: name, goal, cycle dates, weeks, notes. */
export const PlanFields = ({ value, onChange }: PlanFieldsProps) => {
  const { t } = useTranslation();
  const patch = (values: Partial<typeof value>) =>
    onChange({ ...value, ...values });

  return (
    <div className={'space-y-4'}>
      <div className={'grid gap-4 sm:grid-cols-2'}>
        <div className={'space-y-2'}>
          <Label htmlFor={'plan-name'}>{t('training.fields.name')}</Label>
          <Input
            id={'plan-name'}
            maxLength={120}
            onChange={(e) => patch({ name: e.target.value })}
            value={value.name}
          />
        </div>

        <div className={'space-y-2'}>
          <Label htmlFor={'plan-goal'}>{t('training.fields.goal')}</Label>
          <Input
            id={'plan-goal'}
            maxLength={500}
            onChange={(e) => patch({ goal: e.target.value })}
            value={value.goal}
          />
        </div>
      </div>

      <div className={'grid gap-4 sm:grid-cols-3'}>
        <div className={'space-y-2'}>
          <Label htmlFor={'plan-start'}>{t('training.fields.startDate')}</Label>
          <Input
            id={'plan-start'}
            onChange={(e) => patch({ startDate: e.target.value || null })}
            type={'date'}
            value={value.startDate ?? ''}
          />
        </div>

        <div className={'space-y-2'}>
          <Label htmlFor={'plan-end'}>{t('training.fields.endDate')}</Label>
          <Input
            id={'plan-end'}
            onChange={(e) => patch({ endDate: e.target.value || null })}
            type={'date'}
            value={value.endDate ?? ''}
          />
        </div>

        <div className={'space-y-2'}>
          <Label>{t('training.fields.weeks')}</Label>
          <NumberField
            integer
            ariaLabel={t('training.fields.weeks')}
            className={'h-9'}
            onChange={(weeks) => patch({ weeks })}
            value={value.weeks}
          />
        </div>
      </div>

      <div className={'space-y-2'}>
        <Label htmlFor={'plan-notes'}>{t('training.fields.notes')}</Label>
        <Textarea
          id={'plan-notes'}
          maxLength={2000}
          onChange={(e) => patch({ notes: e.target.value })}
          rows={2}
          value={value.notes}
        />
      </div>
    </div>
  );
};
