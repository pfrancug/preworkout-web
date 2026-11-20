import type { SetChipProps } from './types';

import { setValue } from '@lib/workoutView';
import { useTranslation } from 'react-i18next';

/** One set as a compact chip: value, load / assistance, RPE / RIR, note below. */
export const SetChip = ({ set, n, units }: SetChipProps) => {
  const { t } = useTranslation();
  const details = [
    set.weightKg ? `+${set.weightKg} ${units.kg}` : null,
    set.assistance !== 'none'
      ? set.assistanceNote.trim() || t(`training.assistance.${set.assistance}`)
      : null,
    set.rpe !== null ? `RPE ${set.rpe}` : null,
    set.rir !== null ? `RIR ${set.rir}` : null,
  ].filter(Boolean);

  return (
    <div
      title={t('training.view.setN', { n })}
      className={
        set.isWarmup
          ? 'flex min-w-14 flex-col rounded-md border border-dashed px-2.5 py-1.5'
          : 'flex min-w-14 flex-col rounded-md border bg-muted/40 px-2.5 py-1.5'
      }
    >
      <span className={'flex items-baseline gap-1.5'}>
        <span className={'text-base font-semibold tabular-nums'}>
          {setValue(set, units)}
        </span>
        {set.reps !== null && !set.steps?.length && (
          <span className={'text-xs text-muted-foreground'}>{units.reps}</span>
        )}
        {details.length > 0 && (
          <span className={'text-xs font-medium text-primary'}>
            {details.join(' · ')}
          </span>
        )}
      </span>

      {set.isWarmup && (
        <span className={'text-[11px] text-muted-foreground uppercase'}>
          {t('training.fields.warmup')}
        </span>
      )}

      {set.notes.trim() && (
        <span className={'max-w-48 text-xs text-muted-foreground italic'}>
          {set.notes.trim()}
        </span>
      )}
    </div>
  );
};
