import type { ProposalChangeRowProps } from './types';

import { TermTooltip } from '@components/training/TermTooltip';
import { Badge } from '@components/ui/badge';
import { Checkbox } from '@components/ui/checkbox';
import { EM_DASH } from '@constants/display';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const OP_VARIANT = {
  update: 'secondary',
  add: 'default',
  remove: 'destructive',
  replace: 'outline',
} as const;

const show = (v: number | string | null) =>
  v === null || v === '' ? EM_DASH : String(v);

/** One proposed change: what, before -> after, and why. */
export const ProposalChangeRow = ({
  change,
  checked,
  onCheckedChange,
}: ProposalChangeRowProps) => {
  const { t } = useTranslation();

  return (
    <div className={'flex gap-3 rounded-lg border p-3'}>
      {checked !== null && (
        <Checkbox
          checked={checked}
          className={'mt-0.5'}
          onCheckedChange={(v) => onCheckedChange(v === true)}
        />
      )}

      <div className={'min-w-0 flex-1 space-y-1.5'}>
        <div className={'flex flex-wrap items-center gap-2 text-sm'}>
          <Badge variant={OP_VARIANT[change.op]}>
            {t(`training.adjust.ops.${change.op}`)}
          </Badge>

          <span className={'text-muted-foreground'}>{change.dayName}</span>

          {change.exerciseName && (
            <span className={'font-medium'}>{change.exerciseName}</span>
          )}

          {change.newExerciseName && (
            <>
              {change.exerciseName && <ArrowRight className={'h-3.5 w-3.5'} />}

              <span className={'font-medium'}>{change.newExerciseName}</span>
            </>
          )}
        </div>

        {change.fields.length > 0 && (
          <ul className={'grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2'}>
            {change.fields.map((f) => (
              <li
                className={'flex items-center gap-2 tabular-nums'}
                key={f.field}
              >
                <span className={'text-muted-foreground'}>
                  {f.field === 'targetRpe' ? (
                    <TermTooltip term={'rpe'}>
                      {t(`training.adjust.fields.${f.field}`)}
                    </TermTooltip>
                  ) : (
                    t(`training.adjust.fields.${f.field}`)
                  )}
                </span>

                <span className={'line-through opacity-60'}>
                  {show(f.before)}
                </span>

                <ArrowRight className={'h-3 w-3'} />

                <span className={'font-semibold'}>{show(f.after)}</span>
              </li>
            ))}
          </ul>
        )}

        <p className={'text-xs text-muted-foreground'}>{change.reason}</p>
      </div>
    </div>
  );
};
