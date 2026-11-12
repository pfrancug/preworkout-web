import type { IExercise } from '@lib/api';

import { Badge } from '@components/ui/badge';
import { MIDDLE_DOT } from '@constants/display';
import { cn } from '@lib/utils';
import { Dumbbell } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  classifyToken,
  splitExerciseMuscles,
} from '../../../shared/exerciseTokens';

interface ExerciseMuscleTagsProps {
  exercise: IExercise;
  /** Compact single-line chip row for the library list. */
  compact?: boolean;
  /** Labeled chip rows (hover / summary card). */
  dense?: boolean;
  className?: string;
}

type ChipKind = 'primary' | 'secondary' | 'equipment';

const join = (parts: string[]): string => parts.join(` ${MIDDLE_DOT} `);

const visibleEquipment = (equipment: string[]): string[] =>
  equipment.filter((token) => classifyToken(token) === 'equipment');

const TokenChip = ({
  kind,
  token,
  compact = false,
}: {
  kind: ChipKind;
  token: string;
  compact?: boolean;
}) => (
  <Badge
    variant={'outline'}
    className={cn(
      'max-w-full truncate',
      compact && 'px-1.5 py-0 text-[11px] leading-4',
      kind === 'primary' &&
        'border-transparent bg-primary text-primary-foreground',
      kind === 'secondary' && 'border-primary/35 bg-primary/15 text-primary',
      kind === 'equipment' &&
        'rounded-md border-border bg-transparent font-normal text-muted-foreground',
    )}
  >
    {kind === 'equipment' ? (
      <Dumbbell aria-hidden className={'size-3 shrink-0 opacity-70'} />
    ) : null}
    {token}
  </Badge>
);

const ChipRow = ({
  tokens,
  kind,
  compact = false,
  wrap = false,
}: {
  tokens: string[];
  kind: ChipKind;
  compact?: boolean;
  wrap?: boolean;
}) =>
  tokens.length > 0 ? (
    <span
      className={cn(
        'flex min-w-0 items-center gap-1',
        wrap ? 'flex-wrap' : 'flex-nowrap overflow-hidden',
      )}
    >
      {tokens.map((token) => (
        <TokenChip
          compact={compact}
          key={`${kind}-${token}`}
          kind={kind}
          token={token}
        />
      ))}
    </span>
  ) : null;

/** Primary / secondary muscle chips and distinct equipment tags. */
export const ExerciseMuscleTags = ({
  exercise,
  compact = false,
  dense = false,
  className,
}: ExerciseMuscleTagsProps) => {
  const { t } = useTranslation();
  const { primary, secondary, unsplit } = splitExerciseMuscles(exercise);
  const muscles = exercise.muscles.filter(Boolean);
  const equipment = visibleEquipment(exercise.equipment);
  const title = [
    unsplit
      ? join(muscles)
      : [
          primary.length
            ? `${t('training.exercises.musclesMain')}: ${join(primary)}`
            : '',
          secondary.length
            ? `${t('training.exercises.musclesSecondary')}: ${join(secondary)}`
            : '',
        ]
          .filter(Boolean)
          .join('  |  '),
    equipment.length
      ? `${t('training.fields.equipment')}: ${join(equipment)}`
      : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  if (compact) {
    if (muscles.length === 0 && equipment.length === 0) {
      return null;
    }
    const chips: { kind: ChipKind; token: string }[] = unsplit
      ? [
          ...muscles.map((token) => ({ kind: 'secondary' as const, token })),
          ...equipment.map((token) => ({ kind: 'equipment' as const, token })),
        ]
      : [
          ...primary.map((token) => ({ kind: 'primary' as const, token })),
          ...secondary.map((token) => ({ kind: 'secondary' as const, token })),
          ...equipment.map((token) => ({ kind: 'equipment' as const, token })),
        ];

    return (
      <span
        title={title}
        className={cn(
          'flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden',
          className,
        )}
      >
        {chips.map((chip) => (
          <TokenChip
            compact
            key={`${chip.kind}-${chip.token}`}
            kind={chip.kind}
            token={chip.token}
          />
        ))}
      </span>
    );
  }

  if (dense) {
    if (muscles.length === 0 && equipment.length === 0) {
      return null;
    }
    const row = (label: string, tokens: string[], kind: ChipKind) =>
      tokens.length > 0 ? (
        <div className={'flex min-w-0 flex-wrap items-center gap-1'}>
          <span className={'text-muted-foreground'}>{`${label}:`}</span>
          <ChipRow compact wrap kind={kind} tokens={tokens} />
        </div>
      ) : null;

    return (
      <div className={cn('space-y-1', className)}>
        {unsplit ? (
          row(t('training.fields.muscles'), muscles, 'secondary')
        ) : (
          <>
            {row(t('training.exercises.musclesMain'), primary, 'primary')}
            {row(
              t('training.exercises.musclesSecondary'),
              secondary,
              'secondary',
            )}
          </>
        )}
        {row(t('training.fields.equipment'), equipment, 'equipment')}
      </div>
    );
  }

  if (muscles.length === 0 && equipment.length === 0) {
    return null;
  }

  const group = (label: string, tokens: string[], kind: ChipKind) =>
    tokens.length > 0 ? (
      <div className={'space-y-1'}>
        <p className={'text-xs font-medium text-muted-foreground'}>{label}</p>
        <ChipRow wrap kind={kind} tokens={tokens} />
      </div>
    ) : null;

  return (
    <div className={cn('space-y-3', className)}>
      {unsplit ? (
        group(t('training.fields.muscles'), muscles, 'secondary')
      ) : (
        <>
          {group(t('training.exercises.musclesMain'), primary, 'primary')}
          {group(
            t('training.exercises.musclesSecondary'),
            secondary,
            'secondary',
          )}
        </>
      )}
      {group(t('training.fields.equipment'), equipment, 'equipment')}
    </div>
  );
};
