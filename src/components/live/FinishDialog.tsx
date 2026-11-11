import type { ILiveSession } from '@lib/live/session';

import { TermTooltip } from '@components/training/TermTooltip';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Input } from '@components/ui/input';
import { Textarea } from '@components/ui/textarea';
import { elapsedMs, loggedSetCount } from '@lib/live/session';
import { Flag, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatElapsed } from './format';
import { Stepper } from './Stepper';

interface FinishDialogProps {
  open: boolean;
  session: ILiveSession;
  now: number;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (
    values: Partial<Pick<ILiveSession, 'title' | 'notes' | 'rpe'>>,
  ) => void;
  onSave: () => void;
}

/** Finish: summary, title, session RPE and notes, then save as a workout. */
export const FinishDialog = ({
  open,
  session,
  now,
  saving,
  onOpenChange,
  onChange,
  onSave,
}: FinishDialogProps) => {
  const { t } = useTranslation();
  const sets = loggedSetCount(session);
  const exercises = session.exercises.filter(
    (e) => e.item.sets.length > 0,
  ).length;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className={'max-h-[90dvh] overflow-y-auto sm:max-w-md'}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('training.live.finishTitle')}</DialogTitle>
          <DialogDescription>
            {t('training.live.finishSummary', {
              time: formatElapsed(elapsedMs(session, now)),
              exercises,
              sets,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className={'flex flex-col gap-3'}>
          <label className={'flex flex-col gap-1'}>
            <span
              className={'text-xs font-medium text-muted-foreground uppercase'}
            >
              {t('training.fields.title')}
            </span>
            <Input
              className={'h-12 text-base'}
              maxLength={120}
              onChange={(e) => onChange({ title: e.target.value })}
              placeholder={t('training.workouts.untitled')}
              value={session.title}
            />
          </label>

          <Stepper
            ariaLabel={t('training.live.sessionRpe')}
            max={10}
            min={1}
            onChange={(rpe) => onChange({ rpe })}
            size={'md'}
            start={7}
            step={0.5}
            value={session.rpe}
            label={
              <TermTooltip term={'rpe'}>
                {t('training.live.sessionRpe')}
              </TermTooltip>
            }
          />

          <label className={'flex flex-col gap-1'}>
            <span
              className={'text-xs font-medium text-muted-foreground uppercase'}
            >
              {t('training.fields.notes')}
            </span>
            <Textarea
              className={'min-h-20 text-base'}
              maxLength={4000}
              onChange={(e) => onChange({ notes: e.target.value })}
              value={session.notes}
            />
          </label>

          {sets === 0 && (
            <p className={'text-sm text-destructive'}>
              {t('training.live.noSetsYet')}
            </p>
          )}
        </div>

        <DialogFooter className={'flex-row gap-2'}>
          <Button
            className={'h-12 flex-1'}
            onClick={() => onOpenChange(false)}
            variant={'outline'}
          >
            {t('training.live.keepGoing')}
          </Button>
          <Button
            className={'h-12 flex-1'}
            disabled={saving || sets === 0}
            onClick={onSave}
          >
            {saving ? (
              <Loader2 className={'size-4 animate-spin'} />
            ) : (
              <Flag className={'size-4'} />
            )}
            {t('training.live.saveWorkout')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
