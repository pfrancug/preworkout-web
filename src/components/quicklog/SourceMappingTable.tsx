import type { SourceMappingTableProps } from './types';
import type { IExercise, IWorkoutSet } from '@lib/api';
import type { SourceRowStatus } from '@lib/workoutSource';

import { ExerciseRefChip } from '@components/training/ExerciseRefChip';
import { Badge } from '@components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@components/ui/table';
import { EM_DASH } from '@constants/display';
import { setsSummary } from '@lib/quickLog';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

const ROW_CLASS: Record<SourceRowStatus, string> = {
  same: '',
  pending: '',
  changed: 'bg-amber-500/10',
  picked: 'bg-amber-500/10',
  skipped: 'bg-muted/60 text-muted-foreground',
  added: 'bg-emerald-500/10',
};

const BADGE_VARIANT: Record<
  SourceRowStatus,
  'default' | 'secondary' | 'outline' | 'destructive'
> = {
  same: 'outline',
  pending: 'outline',
  changed: 'default',
  picked: 'default',
  skipped: 'secondary',
  added: 'secondary',
};

/** Written name -> parsed match -> saved exercise, with sets parsed vs saved. */
export const SourceMappingTable = ({ rows, byId }: SourceMappingTableProps) => {
  const { t } = useTranslation();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    minutes: t('training.quickLog.minutes'),
    rest: t('training.quickLog.rest'),
  };
  const exerciseCell = (id: string | null, changed: boolean) => {
    const exercise: IExercise | undefined = id ? byId.get(id) : undefined;
    if (!exercise) {
      return <span className={'text-muted-foreground'}>{EM_DASH}</span>;
    }

    return (
      <span className={cn(changed && 'rounded ring-2 ring-amber-500/60')}>
        <ExerciseRefChip byId={byId} exercise={exercise} />
      </span>
    );
  };
  const setsCell = (sets: IWorkoutSet[] | null, changed: boolean) =>
    sets ? (
      <span className={cn('font-mono text-xs', changed && 'font-semibold')}>
        {setsSummary(sets, units)}
      </span>
    ) : null;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('training.source.columns.written')}</TableHead>
          <TableHead>{t('training.source.columns.parsed')}</TableHead>
          <TableHead>{t('training.source.columns.saved')}</TableHead>
          <TableHead>{t('training.source.columns.parsedSets')}</TableHead>
          <TableHead>{t('training.source.columns.savedSets')}</TableHead>
          <TableHead>{t('training.source.columns.status')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow className={ROW_CLASS[row.status]} key={row.key}>
            <TableCell className={'font-mono text-xs whitespace-normal'}>
              {row.written ?? (
                <span className={'italic'}>
                  {t('training.source.addedByHand')}
                </span>
              )}
            </TableCell>
            <TableCell className={'whitespace-normal'}>
              <div className={'flex flex-wrap items-center gap-1'}>
                {exerciseCell(row.parsedId, false)}
                {row.written !== null && (
                  <span className={'text-xs text-muted-foreground'}>
                    {t(`training.source.via.${row.matchedVia ?? 'none'}`)}
                  </span>
                )}
              </div>
            </TableCell>
            <TableCell className={'whitespace-normal'}>
              {exerciseCell(row.savedId, row.exerciseChanged)}
            </TableCell>
            <TableCell>{setsCell(row.parsedSets, false)}</TableCell>
            <TableCell>{setsCell(row.savedSets, row.setsChanged)}</TableCell>
            <TableCell>
              <Badge variant={BADGE_VARIANT[row.status]}>
                {t(`training.source.status.${row.status}`)}
              </Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
