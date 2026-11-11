import type { DayWorkoutsProps } from './types';

import { Button } from '@components/ui/button';
import { useExercises } from '@hooks/useExercises';
import { useWorkouts } from '@hooks/useWorkouts';
import { Dumbbell, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ExerciseChipList } from './ExerciseChipList';

/** Calendar day view: workouts logged on the day + quick "log workout". */
export const DayWorkouts = ({ date }: DayWorkoutsProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workouts } = useWorkouts();
  const { byId } = useExercises();
  const dayWorkouts = workouts.filter((w) => w.date === date);

  return (
    <div className={'space-y-2'}>
      <div className={'flex items-center justify-between gap-2'}>
        <p className={'text-sm font-medium'}>
          {t('training.workouts.dayTitle')}
        </p>

        <Button
          onClick={() => navigate(`/workouts/new?date=${date}`)}
          size={'sm'}
          variant={'ghost'}
        >
          <Plus className={'mr-1 h-4 w-4'} />
          {t('training.workouts.logForDay')}
        </Button>
      </div>

      {dayWorkouts.map((w) => (
        // A div, not a button: the exercise chips inside are interactive
        <div
          key={w.id}
          onClick={() => navigate(`/workouts/${w.id}`)}
          role={'link'}
          tabIndex={0}
          className={
            'flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50'
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              navigate(`/workouts/${w.id}`);
            }
          }}
        >
          <Dumbbell className={'h-4 w-4 shrink-0 text-primary'} />

          <div className={'flex min-w-0 flex-1 flex-col gap-0.5'}>
            <span className={'truncate text-sm'}>
              {w.title || t('training.workouts.untitled')}
            </span>

            <ExerciseChipList
              byId={byId}
              ids={w.exerciseIds}
              names={w.exerciseNames}
            />

            {w.setNotes.length > 0 && (
              <span
                className={'truncate text-xs text-muted-foreground/80 italic'}
                title={w.setNotes.join('\n')}
              >
                {w.setNotes.join(' · ')}
              </span>
            )}
          </div>

          <span className={'shrink-0 text-xs text-muted-foreground'}>
            {t('training.workouts.setsCount', { count: w.setCount })}
          </span>
        </div>
      ))}
    </div>
  );
};
