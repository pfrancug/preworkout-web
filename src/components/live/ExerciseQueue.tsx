import type { IExercise } from '@lib/api';
import type { ILiveExercise } from '@lib/live/session';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { RIGHT_ARROW } from '@constants/display';
import { cn } from '@lib/utils';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Circle,
  CircleDot,
  EllipsisVertical,
  RotateCcw,
  SkipForward,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ExerciseQueueProps {
  exercises: ILiveExercise[];
  current: number;
  byId: Map<string, IExercise>;
  groupLabels: Map<string, string>;
  onSelect: (index: number) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onSkip: (index: number) => void;
  onReopen: (index: number) => void;
  onUngroup: (index: number) => void;
  onRemove: (index: number) => void;
}

const nameOf = (e: ILiveExercise, byId: Map<string, IExercise>) =>
  (e.item.sequence.length > 1 ? e.item.sequence : [e.item.exerciseId])
    .map((id) => byId.get(id)?.name ?? id)
    .join(` ${RIGHT_ARROW} `);

/** All exercises of the session: status, sets x / y, jump, reorder, skip. */
export const ExerciseQueue = ({
  exercises,
  current,
  byId,
  groupLabels,
  onSelect,
  onMove,
  onSkip,
  onReopen,
  onUngroup,
  onRemove,
}: ExerciseQueueProps) => {
  const { t } = useTranslation();

  return (
    <ol className={'space-y-1.5'}>
      {exercises.map((e, i) => {
        const isCurrent = i === current;
        const Icon =
          e.status === 'done'
            ? Check
            : e.status === 'skipped'
              ? SkipForward
              : isCurrent
                ? CircleDot
                : Circle;
        const group = e.item.groupId ? groupLabels.get(e.item.groupId) : null;

        return (
          <li
            key={e.item.id}
            className={cn(
              'flex items-center gap-1 rounded-xl border bg-card transition-colors',
              isCurrent && 'border-primary ring-1 ring-primary/40',
              e.status === 'skipped' && 'opacity-60',
            )}
          >
            <button
              onClick={() => onSelect(i)}
              type={'button'}
              className={
                'flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left'
              }
            >
              <Icon
                className={cn(
                  'size-5 shrink-0',
                  e.status === 'done' || isCurrent
                    ? 'text-primary'
                    : 'text-muted-foreground',
                )}
              />
              <span className={'min-w-0 flex-1'}>
                <span className={'block truncate font-medium'}>
                  {nameOf(e, byId)}
                </span>
                <span
                  className={
                    'flex items-center gap-2 text-xs text-muted-foreground tabular-nums'
                  }
                >
                  {t('training.live.setsProgress', {
                    done: e.item.sets.length,
                    planned: e.plannedSets,
                  })}
                  {group && (
                    <Badge className={'px-1.5 py-0'} variant={'secondary'}>
                      {t('training.live.supersetLabel', { label: group })}
                    </Badge>
                  )}
                </span>
              </span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label={t('training.live.exerciseActions')}
                  className={'size-12 shrink-0'}
                  size={'icon'}
                  variant={'ghost'}
                >
                  <EllipsisVertical className={'size-5'} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={'end'} className={'min-w-52'}>
                <DropdownMenuItem
                  className={'min-h-11'}
                  disabled={i === 0}
                  onSelect={() => onMove(i, -1)}
                >
                  <ArrowUp />
                  {t('training.workouts.moveUp')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={'min-h-11'}
                  disabled={i === exercises.length - 1}
                  onSelect={() => onMove(i, 1)}
                >
                  <ArrowDown />
                  {t('training.workouts.moveDown')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {e.status === 'done' || e.status === 'skipped' ? (
                  <DropdownMenuItem
                    className={'min-h-11'}
                    onSelect={() => onReopen(i)}
                  >
                    <RotateCcw />
                    {t('training.live.reopen')}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    className={'min-h-11'}
                    onSelect={() => onSkip(i)}
                  >
                    <SkipForward />
                    {t('training.live.skip')}
                  </DropdownMenuItem>
                )}
                {e.item.groupId && (
                  <DropdownMenuItem
                    className={'min-h-11'}
                    onSelect={() => onUngroup(i)}
                  >
                    <Unlink />
                    {t('training.live.ungroup')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  className={'min-h-11 text-destructive'}
                  disabled={e.item.sets.length > 0}
                  onSelect={() => onRemove(i)}
                >
                  <Trash2 />
                  {t('training.workouts.removeExercise')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ol>
  );
};
