import type { ExerciseProgressCardProps } from './types';

import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@components/ui/table';
import { EM_DASH } from '@constants/display';
import { formatNumber, formatSigned, headlineBest } from '@lib/analytics';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

const MAX_ROWS = 8;

/** Best set per exercise in the range vs the previous period (13.4). */
export const ExerciseProgressCard = ({
  summary,
}: ExerciseProgressCardProps) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows = summary.exercises.slice(0, MAX_ROWS);

  const unit = (measurement: string, best: number | null) => {
    if (best === null) {
      return EM_DASH;
    }
    const value = formatNumber(best, lang);
    if (measurement === 'hold') {
      return `${value} ${t('training.units.seconds')}`;
    }
    if (measurement === 'reps_weight') {
      return `+${value} ${t('training.units.kg')}`;
    }

    return `${value} ${t('training.units.reps')}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className={'text-base'}>
          {t('dashboard.analytics.exerciseProgress')}
        </CardTitle>
      </CardHeader>

      <CardContent>
        {rows.length === 0 ? (
          <p className={'text-sm text-muted-foreground'}>
            {t('dashboard.analytics.noExercises')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('dashboard.analytics.exercise')}</TableHead>
                <TableHead className={'text-right'}>
                  {t('dashboard.analytics.best')}
                </TableHead>
                <TableHead className={'text-right'}>
                  {t('dashboard.analytics.vsPrevious')}
                </TableHead>
                <TableHead className={'text-right'}>
                  {t('dashboard.analytics.volume')}
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {rows.map((row) => {
                const current = headlineBest(row.current, row.measurement);
                const previous = headlineBest(row.previous, row.measurement);
                const delta =
                  current !== null && previous !== null
                    ? current - previous
                    : null;
                const volume =
                  row.measurement === 'hold'
                    ? `${row.current.totalHoldSeconds} ${t('training.units.seconds')}`
                    : `${row.current.totalReps} ${t('training.units.reps')}`;

                return (
                  <TableRow key={row.exerciseId}>
                    <TableCell className={'max-w-40 truncate'}>
                      {row.name}
                      <span className={'block text-xs text-muted-foreground'}>
                        {t('dashboard.analytics.sessions', {
                          count: row.current.sessions,
                        })}
                      </span>
                    </TableCell>
                    <TableCell className={'text-right tabular-nums'}>
                      {unit(row.measurement, current)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right tabular-nums',
                        delta !== null && delta > 0 && 'text-green-600',
                        delta !== null && delta < 0 && 'text-destructive',
                      )}
                    >
                      {delta === null ? EM_DASH : formatSigned(delta, lang)}
                    </TableCell>
                    <TableCell className={'text-right text-xs tabular-nums'}>
                      {volume}
                      {row.current.volumeKg > 0 && (
                        <span className={'block text-muted-foreground'}>
                          {`${row.current.volumeKg} ${t('training.units.kg')}`}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
};
