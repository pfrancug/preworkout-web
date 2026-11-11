import type { AddMode, ILiveSession } from '@lib/live/session';

import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { ExercisePicker } from '@components/training/ExercisePicker';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { MIDDLE_DOT } from '@constants/display';
import { useExercises } from '@hooks/useExercises';
import { useLivePrefs } from '@hooks/useLivePrefs';
import { useLiveSession } from '@hooks/useLiveSession';
import { useNow } from '@hooks/useNow';
import { useWakeLock } from '@hooks/useWakeLock';
import { saveWorkout } from '@lib/api';
import { beep, canVibrate, unlockAudio, vibrate } from '@lib/live/alerts';
import {
  addExercise,
  adjustRest,
  closeRest,
  countedExerciseId,
  deleteSet,
  elapsedMs,
  finishExercise,
  goTo,
  logSet,
  moveExercise,
  nextOpenIndex,
  pauseSession,
  removeExercise,
  reopenExercise,
  restRemaining,
  resumeSession,
  setPending,
  setTimerElapsed,
  skipExercise,
  startExercise,
  startSetTimer,
  stopSetTimer,
  toWorkoutInput,
  ungroupExercise,
  updateExercise,
  updateSet,
} from '@lib/live/session';
import { formatTarget } from '@lib/training';
import { cn } from '@lib/utils';
import {
  Check,
  ChevronDown,
  EllipsisVertical,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { CurrentExercise } from './CurrentExercise';
import { ExerciseQueue } from './ExerciseQueue';
import { FinishDialog } from './FinishDialog';
import { formatElapsed } from './format';
import { LoggedSets } from './LoggedSets';
import { RestBar } from './RestBar';
import { SetEditDialog } from './SetEditDialog';
import { SetEntry } from './SetEntry';
import { SetTimerCard } from './SetTimerCard';

const ADD_MODES: AddMode[] = ['end', 'next', 'superset', 'combo'];

/** The running session: header clocks, current exercise, entry, thumb dock. */
export const LiveWorkoutView = ({ session }: { session: ILiveSession }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { update, set: setSession, personId } = useLiveSession();
  const { byId } = useExercises();
  const { prefs, update: updatePrefs } = useLivePrefs();
  const paused = session.pausedAt !== null;
  const now = useNow(true, 250);
  const wake = useWakeLock(!paused);
  const [picker, setPicker] = useState<AddMode | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const index = session.current;
  const current = session.exercises.at(index);
  const counted = current ? byId.get(countedExerciseId(current)) : undefined;
  const measurement = counted?.measurement ?? 'reps';
  const timerField =
    measurement === 'hold'
      ? 'holdSeconds'
      : measurement === 'distance_time' ||
          (current?.pending.durationSeconds ?? null) !== null
        ? 'durationSeconds'
        : null;
  /** Hold: count down from the plan target; timed blocks: plain stopwatch. */
  const timerTarget =
    timerField === 'holdSeconds'
      ? (current?.target?.targetHoldMax ??
        current?.target?.targetHoldMin ??
        null)
      : null;
  const nextIndex = current ? nextOpenIndex(session, index) : null;
  const next = nextIndex !== null ? session.exercises[nextIndex] : undefined;
  const logged = current?.item.sets.length ?? 0;
  const planned = current?.plannedSets ?? 0;
  const closed = current?.status === 'done' || current?.status === 'skipped';
  const allDone = !!current && closed && nextIndex === null;

  const groupLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const e of session.exercises) {
      if (e.item.groupId && !labels.has(e.item.groupId)) {
        labels.set(e.item.groupId, String.fromCharCode(65 + labels.size));
      }
    }

    return labels;
  }, [session.exercises]);

  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };

  const signal = (count: number) => {
    if (prefs.sound) {
      beep(count);
    }
    if (prefs.vibrate) {
      vibrate(count > 1 ? [200, 100, 200] : 150);
    }
  };

  // End of rest / set timer target: beep + vibrate once
  const restLeft = session.rest ? restRemaining(session.rest, now) : null;
  const restDue =
    !paused &&
    !!session.rest &&
    !session.rest.alerted &&
    restLeft !== null &&
    restLeft <= 0;
  const timerDue =
    !paused &&
    !!session.setTimer &&
    !session.setTimer.alerted &&
    session.setTimer.targetSec !== null &&
    setTimerElapsed(session.setTimer, now) >= session.setTimer.targetSec;

  useEffect(() => {
    if (!restDue) {
      return;
    }
    signal(3);
    update((s) => (s.rest ? { ...s, rest: { ...s.rest, alerted: true } } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per due rest
  }, [restDue]);

  useEffect(() => {
    if (!timerDue) {
      return;
    }
    signal(2);
    update((s) =>
      s.setTimer ? { ...s, setTimer: { ...s.setTimer, alerted: true } } : s,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per due timer
  }, [timerDue]);

  const act = (fn: (s: ILiveSession, at: number) => ILiveSession) => {
    unlockAudio();
    update((s) => fn(s, Date.now()));
  };

  const handleLogSet = () =>
    act((s, at) => {
      const stopped =
        s.setTimer && timerField ? stopSetTimer(s, at, timerField) : s;

      return logSet(stopped, at);
    });

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveWorkout(
        personId,
        null,
        toWorkoutInput(session, Date.now()),
      );
      navigate(`/workouts/${saved.id}`, { replace: true });
      setSession(null);
      toast.success(t('training.live.saved'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      setSaving(false);
    }
  };

  const handleDiscard = async () => {
    navigate('/workouts');
    setSession(null);
    toast.success(t('training.live.discarded'));
  };

  const elapsed = formatElapsed(elapsedMs(session, now));
  const headerLine = current
    ? `${byId.get(current.item.exerciseId)?.name ?? current.item.exerciseId} ${MIDDLE_DOT} ${t(
        'training.live.setOf',
        {
          n: Math.min(logged + 1, Math.max(planned, logged)),
          total: Math.max(planned, logged),
        },
      )}`
    : t('training.live.noExercises');

  const nextTarget =
    next?.target && byId.get(countedExerciseId(next))
      ? formatTarget(
          next.target,
          byId.get(countedExerciseId(next))!.measurement,
          units,
        )
      : '';

  const bigButton = 'h-14 rounded-xl text-base font-semibold';

  /** Thumb-zone buttons for the current state. */
  const dockButtons = () => {
    if (paused) {
      return (
        <Button
          className={cn(bigButton, 'flex-1')}
          onClick={() => act(resumeSession)}
        >
          <Play className={'size-5'} />
          {t('training.live.resume')}
        </Button>
      );
    }
    if (!current) {
      return (
        <Button
          className={cn(bigButton, 'flex-1')}
          onClick={() => setPicker('end')}
        >
          <Plus className={'size-5'} />
          {t('training.workouts.addExercise')}
        </Button>
      );
    }
    if (allDone) {
      return (
        <>
          <Button
            className={cn(bigButton, 'flex-1')}
            onClick={() => setPicker('end')}
            variant={'outline'}
          >
            <Plus className={'size-5'} />
            {t('training.live.addShort')}
          </Button>
          <Button
            className={cn(bigButton, 'flex-[2]')}
            onClick={() => setFinishOpen(true)}
          >
            <Flag className={'size-5'} />
            {t('training.live.finish')}
          </Button>
        </>
      );
    }
    if (closed) {
      return (
        <>
          <Button
            className={cn(bigButton, 'flex-1')}
            onClick={() => act((s) => reopenExercise(s, index))}
            variant={'outline'}
          >
            <RotateCcw className={'size-5'} />
            {t('training.live.reopen')}
          </Button>
          <Button
            className={cn(bigButton, 'flex-[2]')}
            onClick={() => nextIndex !== null && act((s) => goTo(s, nextIndex))}
          >
            <SkipForward className={'size-5'} />
            {t('training.live.nextExercise')}
          </Button>
        </>
      );
    }
    if (current.status === 'pending') {
      return (
        <>
          <Button
            className={cn(bigButton, 'flex-1')}
            onClick={() => act((s) => skipExercise(s, index))}
            variant={'outline'}
          >
            <SkipForward className={'size-5'} />
            {t('training.live.skip')}
          </Button>
          <Button
            className={cn(bigButton, 'flex-[2]')}
            onClick={() => act((s, at) => startExercise(s, index, at))}
          >
            <Play className={'size-5'} />
            {t('training.live.startExercise')}
          </Button>
        </>
      );
    }
    if (logged < planned) {
      return (
        <>
          <Button
            className={cn(bigButton, 'flex-1')}
            onClick={() => act((s, at) => finishExercise(s, index, at))}
            variant={'outline'}
          >
            <Check className={'size-5'} />
            {t('training.live.finishExerciseShort')}
          </Button>
          <Button className={cn(bigButton, 'flex-[2]')} onClick={handleLogSet}>
            <Check className={'size-5'} />
            {t('training.live.logSet', { n: logged + 1 })}
          </Button>
        </>
      );
    }

    return (
      <>
        <Button
          className={cn(bigButton, 'flex-1')}
          variant={'outline'}
          onClick={() =>
            act((s) => updateExercise(s, index, { plannedSets: planned + 1 }))
          }
        >
          <Plus className={'size-5'} />
          {t('training.workouts.addSet')}
        </Button>
        <Button
          className={cn(bigButton, 'flex-[2]')}
          onClick={() => act((s, at) => finishExercise(s, index, at))}
        >
          {nextIndex !== null ? (
            <SkipForward className={'size-5'} />
          ) : (
            <Check className={'size-5'} />
          )}
          {nextIndex !== null
            ? t('training.live.nextExercise')
            : t('training.live.finishExercise')}
        </Button>
      </>
    );
  };

  const editingSet = editing !== null ? current?.item.sets[editing] : undefined;

  return (
    <div className={'flex h-full min-h-0 flex-col'} onPointerDown={unlockAudio}>
      <header
        className={
          'flex shrink-0 items-center gap-1 border-b bg-background/95 px-2 pt-[max(env(safe-area-inset-top),0.25rem)] pb-1 backdrop-blur'
        }
      >
        <Button
          aria-label={t('training.live.minimize')}
          className={'size-12'}
          onClick={() => navigate('/workouts')}
          size={'icon'}
          variant={'ghost'}
        >
          <ChevronDown className={'size-6'} />
        </Button>

        <div className={'min-w-0 flex-1 px-1'}>
          <p
            className={cn(
              'text-2xl leading-tight font-bold tabular-nums',
              paused && 'animate-pulse text-muted-foreground',
            )}
          >
            {elapsed}
          </p>
          <p className={'truncate text-xs text-muted-foreground'}>
            {headerLine}
          </p>
        </div>

        <Button
          className={'size-12'}
          onClick={() => act(paused ? resumeSession : pauseSession)}
          size={'icon'}
          variant={'secondary'}
          aria-label={
            paused ? t('training.live.resume') : t('training.live.pause')
          }
        >
          {paused ? (
            <Play className={'size-6'} />
          ) : (
            <Pause className={'size-6'} />
          )}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label={t('training.live.menu')}
              className={'size-12'}
              size={'icon'}
              variant={'ghost'}
            >
              <EllipsisVertical className={'size-6'} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={'end'} className={'min-w-60'}>
            <DropdownMenuLabel>
              {t('training.live.addExercise')}
            </DropdownMenuLabel>
            {ADD_MODES.filter((m) => current || m === 'end').map((mode) => (
              <DropdownMenuItem
                className={'min-h-11'}
                key={mode}
                onSelect={() => setPicker(mode)}
              >
                <Plus />
                {t(`training.live.addMode.${mode}`)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={prefs.sound}
              className={'min-h-11'}
              onCheckedChange={(sound) => {
                unlockAudio();
                updatePrefs({ sound });
              }}
            >
              {t('training.live.sound')}
            </DropdownMenuCheckboxItem>
            {canVibrate() && (
              <DropdownMenuCheckboxItem
                checked={prefs.vibrate}
                className={'min-h-11'}
                onCheckedChange={(v) => updatePrefs({ vibrate: v })}
              >
                {t('training.live.vibration')}
              </DropdownMenuCheckboxItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={'min-h-11'}
              onSelect={() => setFinishOpen(true)}
            >
              <Flag />
              {t('training.live.finish')}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={'min-h-11 text-destructive'}
              onSelect={() => setDiscardOpen(true)}
            >
              <Trash2 />
              {t('training.live.discard')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className={'flex min-h-0 flex-1 flex-col short-landscape:flex-row'}>
        <main
          className={
            'min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain'
          }
        >
          <div className={'mx-auto flex w-full max-w-2xl flex-col gap-5 p-4'}>
            {paused && (
              <div
                className={
                  'rounded-xl border border-primary/50 bg-primary/10 px-4 py-3 text-sm font-medium'
                }
              >
                {t('training.live.pausedNotice')}
              </div>
            )}

            {current ? (
              <>
                <CurrentExercise
                  byId={byId}
                  count={session.exercises.length}
                  exercise={current}
                  index={index}
                  groupLabel={
                    current.item.groupId
                      ? (groupLabels.get(current.item.groupId) ?? null)
                      : null
                  }
                  onRestChange={(restSeconds) =>
                    act((s) => updateExercise(s, index, { restSeconds }))
                  }
                />

                {!closed && timerField && (
                  <SetTimerCard
                    now={now}
                    targetSec={timerTarget}
                    timer={session.setTimer}
                    onStart={() =>
                      act((s, at) =>
                        startSetTimer(
                          s.exercises[s.current]?.status === 'pending'
                            ? startExercise(s, s.current, at)
                            : s,
                          at,
                          timerTarget,
                        ),
                      )
                    }
                    onStop={() =>
                      act((s, at) => stopSetTimer(s, at, timerField))
                    }
                  />
                )}

                {!closed && (
                  <section className={'rounded-2xl border bg-card p-4'}>
                    <p className={'mb-3 text-sm font-semibold'}>
                      {t('training.live.nextSetEntry', { n: logged + 1 })}
                    </p>
                    <SetEntry
                      exercise={counted}
                      set={current.pending}
                      onChange={(pending) =>
                        act((s) => setPending(s, index, pending))
                      }
                    />
                  </section>
                )}

                <LoggedSets onEdit={setEditing} sets={current.item.sets} />
              </>
            ) : (
              <div
                className={'rounded-2xl border border-dashed p-6 text-center'}
              >
                <p className={'text-base font-medium'}>
                  {t('training.live.emptyTitle')}
                </p>
                <p className={'mt-1 text-sm text-muted-foreground'}>
                  {t('training.live.emptyHint')}
                </p>
              </div>
            )}

            {session.exercises.length > 0 && (
              <section className={'space-y-2'}>
                <p
                  className={
                    'text-xs font-medium text-muted-foreground uppercase'
                  }
                >
                  {t('training.live.queue')}
                </p>
                <ExerciseQueue
                  byId={byId}
                  current={index}
                  exercises={session.exercises}
                  groupLabels={groupLabels}
                  onMove={(i, dir) => act((s) => moveExercise(s, i, dir))}
                  onRemove={(i) => act((s) => removeExercise(s, i))}
                  onReopen={(i) => act((s) => goTo(reopenExercise(s, i), i))}
                  onSelect={(i) => act((s) => goTo(s, i))}
                  onSkip={(i) => act((s) => skipExercise(s, i))}
                  onUngroup={(i) => act((s) => ungroupExercise(s, i))}
                />
              </section>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className={'h-12 self-start rounded-xl'}
                  variant={'outline'}
                >
                  <Plus className={'size-5'} />
                  {t('training.live.addExercise')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={'start'} className={'min-w-60'}>
                {ADD_MODES.filter((m) => current || m === 'end').map((mode) => (
                  <DropdownMenuItem
                    className={'min-h-11'}
                    key={mode}
                    onSelect={() => setPicker(mode)}
                  >
                    {t(`training.live.addMode.${mode}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {!wake.supported && (
              <p className={'text-xs text-muted-foreground'}>
                {t('training.live.wakeLockUnavailable')}
              </p>
            )}
          </div>
        </main>

        <footer
          className={
            'shrink-0 border-t bg-background/95 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur short-landscape:flex short-landscape:w-[22rem] short-landscape:flex-col short-landscape:justify-end short-landscape:overflow-y-auto short-landscape:border-t-0 short-landscape:border-l short-landscape:pr-[max(env(safe-area-inset-right),0.75rem)]'
          }
        >
          <div className={'mx-auto flex w-full max-w-2xl flex-col gap-2'}>
            {session.rest && (
              <RestBar
                now={now}
                onAdjust={(delta) => act((s, at) => adjustRest(s, delta, at))}
                onSkip={() => act(closeRest)}
                paused={paused}
                rest={session.rest}
              />
            )}

            {next && (
              <p className={'truncate px-1 text-sm text-muted-foreground'}>
                <span className={'font-medium uppercase'}>
                  {t('training.live.next')}
                </span>
                {': '}
                <span className={'font-semibold text-foreground'}>
                  {byId.get(next.item.exerciseId)?.name ?? next.item.exerciseId}
                </span>
                {nextTarget && ` ${MIDDLE_DOT} ${nextTarget}`}
              </p>
            )}

            <div className={'flex gap-2'}>{dockButtons()}</div>
          </div>
        </footer>
      </div>

      <ExercisePicker
        onOpenChange={(open) => !open && setPicker(null)}
        open={picker !== null}
        onSelect={(exercise) => {
          const mode = picker ?? 'end';
          act((s) => {
            const added = addExercise(s, exercise, mode, prefs.defaultRest);

            return mode === 'end' && s.exercises.length === 0
              ? goTo(added, 0)
              : added;
          });
          setPicker(null);
        }}
      />

      {current && editingSet && editing !== null && (
        <SetEditDialog
          open
          exercise={counted}
          onOpenChange={(open) => !open && setEditing(null)}
          set={editingSet}
          setNumber={editing + 1}
          onDelete={() => {
            act((s) => deleteSet(s, index, editing));
            setEditing(null);
          }}
          onSave={(value) => {
            act((s) => updateSet(s, index, editing, value));
            setEditing(null);
          }}
        />
      )}

      <FinishDialog
        now={now}
        onChange={(values) => update((s) => ({ ...s, ...values }))}
        onOpenChange={setFinishOpen}
        onSave={handleSave}
        open={finishOpen}
        saving={saving}
        session={session}
      />

      <ConfirmDeleteDialog
        confirmLabel={t('training.live.discard')}
        description={t('training.live.discardConfirm')}
        onConfirm={handleDiscard}
        onOpenChange={setDiscardOpen}
        open={discardOpen}
        title={t('training.live.discardTitle')}
      />
    </div>
  );
};
