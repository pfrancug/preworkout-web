import type { ComboStepField } from '../../../shared/workoutSets';
import type { LogSheetState } from './LogSheet';
import type { IExercise, IWorkoutSet } from '@lib/api';
import type { AddMode, ILiveExercise, ILiveSession } from '@lib/live/session';
import type { PointerEvent, ReactNode } from 'react';

import { ExerciseRefChip } from '@components/training/ExerciseRefChip';
import { EN_DASH, MIDDLE_DOT, MINUS, RIGHT_ARROW } from '@constants/display';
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
  ensureComboPending,
  finishExercise,
  goTo,
  incompleteExercises,
  logSet,
  nextOpenIndex,
  pauseSession,
  removeIncomplete,
  reopenExercise,
  restRemaining,
  resumeSession,
  setPending,
  setPendingSteps,
  setTimerElapsed,
  skipExercise,
  skipIncomplete,
  startSetTimer,
  stopSetTimer,
  toWorkoutInput,
  updateExercise,
  updateSet,
  workoutFromInput,
} from '@lib/live/session';
import { isQueuedSave, removeOutboxMatching } from '@lib/outbox/outbox';
import { cn } from '@lib/utils';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Flag,
  ListOrdered,
  Pause,
  Play,
  Plus,
  SkipForward,
  Square,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { isComboSequence } from '../../../shared/workoutSets';
import { ComboSetPills, ComboStepList } from './ComboSteps';
import { FinishScreen } from './FinishScreen';
import { formatClock, formatElapsed } from './format';
import { LogSheet } from './LogSheet';
import { exerciseName, groupLabelsOf, setText } from './names';
import {
  AddSheet,
  ConfirmSheet,
  ExercisesSheet,
  MenuSheet,
  UnfinishedSheet,
} from './sheets';
import { LvIconButton, LvPill, Ring, RollText } from './ui';

import './live.css';

type Sheet = 'log' | 'list' | 'add' | 'menu' | 'discard' | 'unfinished' | null;
type Mood = 'active' | 'rest' | 'done' | 'paused';

const range = (min: number | null, max: number | null): string | null =>
  min !== null && max !== null && min !== max
    ? `${min}${EN_DASH}${max}`
    : (max ?? min) !== null
      ? String(max ?? min)
      : null;

/** Thin story-style progress: one segment per exercise. */
const Segments = ({ session }: { session: ILiveSession }) => (
  <div className={'flex gap-1 px-5'}>
    {session.exercises.map((e, i) => {
      const planned = Math.max(e.plannedSets, e.item.sets.length, 1);
      const fill =
        e.status === 'done' || e.status === 'skipped'
          ? 1
          : e.item.sets.length / planned;

      return (
        <span
          key={e.item.id}
          className={
            'relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/12'
          }
        >
          <span
            className={cn(
              'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-[var(--lv-spring)]',
              e.status === 'skipped'
                ? 'bg-white/25'
                : i === session.current
                  ? 'bg-gradient-to-r from-[var(--lv-glow)] to-[var(--lv-glow-2)] shadow-[0_0_8px_var(--lv-glow)]'
                  : 'bg-white/80',
            )}
            style={{
              width: `${Math.max(fill, i === session.current ? 0.06 : 0) * 100}%`,
            }}
          />
        </span>
      );
    })}
  </div>
);

/** Set progress dots: done, current (wide, glowing), to go. */
const Dots = ({ done, total }: { done: number; total: number }) => (
  <div className={'flex items-center justify-center gap-1.5'}>
    {Array.from({ length: Math.max(total, done) }, (_, i) => (
      <span
        key={i}
        className={cn(
          'h-2 rounded-full transition-all duration-500 ease-[var(--lv-spring)]',
          i < done
            ? 'w-2 bg-white'
            : i === done
              ? 'w-6 bg-gradient-to-r from-[var(--lv-glow)] to-[var(--lv-glow-2)] shadow-[0_0_10px_var(--lv-glow)]'
              : 'w-2 bg-white/20',
        )}
      />
    ))}
  </div>
);

/** The big round primary button; tap or swipe it up. */
const Orb = ({
  onPress,
  children,
  label,
  size = 96,
}: {
  onPress: () => void;
  children: ReactNode;
  label: string;
  size?: number;
}) => {
  const [lift, setLift] = useState(0);
  const start = useRef<number | null>(null);
  const fired = useRef(false);

  const onDown = (e: PointerEvent) => {
    start.current = e.clientY;
    fired.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (start.current === null) {
      return;
    }
    const dy = Math.min(0, e.clientY - start.current);
    setLift(Math.max(dy, -90));
    if (dy < -70 && !fired.current) {
      fired.current = true;
      onPress();
    }
  };
  const onUp = () => {
    start.current = null;
    setLift(0);
  };

  return (
    <button
      aria-label={label}
      onClick={() => !fired.current && onPress()}
      onPointerCancel={onUp}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      type={'button'}
      className={
        'lv-cta lv-orb grid shrink-0 touch-none place-items-center rounded-full active:scale-95'
      }
      style={{
        width: size,
        height: size,
        transform: `translateY(${lift}px) scale(${1 + Math.abs(lift) / 600})`,
        transition: lift === 0 ? 'transform 420ms var(--lv-bounce)' : 'none',
      }}
    >
      {children}
    </button>
  );
};

const SideButton = ({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <div className={'flex w-20 flex-col items-center gap-1.5'}>
    <LvIconButton
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size={58}
    >
      {icon}
    </LvIconButton>
    <span className={'text-[11px] font-medium text-[var(--lv-muted)]'}>
      {label}
    </span>
  </div>
);

/** The running session: one focus per state (set, rest, done), sheets for the rest. */
export const LiveWorkoutView = ({ session }: { session: ILiveSession }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { update, set: setSession, personId } = useLiveSession();
  const { byId, exercises } = useExercises();
  const { prefs, update: updatePrefs } = useLivePrefs();
  const paused = session.pausedAt !== null;
  const now = useNow(true, 250);
  const wake = useWakeLock(!paused);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [log, setLog] = useState<LogSheetState | null>(null);
  const [editing, setEditing] = useState<{
    index: number;
    setIndex: number;
  } | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [addGroupId, setAddGroupId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dir, setDir] = useState<'left' | 'right' | null>(null);
  const [timedStep, setTimedStep] = useState<{
    index: number;
    field: ComboStepField;
  } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const index = session.current;
  const current = session.exercises.at(index);
  const measurementOf = (e: ILiveExercise) =>
    byId.get(countedExerciseId(e))?.measurement ?? 'reps';
  const measureId = (id: string) => byId.get(id)?.measurement ?? 'reps';
  const comboSig = session.exercises
    .map((item) => item.item.sequence.join(','))
    .join('|');
  const timerFieldOf = (e: ILiveExercise) =>
    measurementOf(e) === 'hold'
      ? ('holdSeconds' as const)
      : measurementOf(e) === 'distance_time' ||
          e.pending.durationSeconds !== null
        ? ('durationSeconds' as const)
        : null;
  const nextIndex = current ? nextOpenIndex(session, index) : null;
  const logged = current?.item.sets.length ?? 0;
  const planned = current ? Math.max(current.plannedSets, logged) : 0;
  const closed = current?.status === 'done' || current?.status === 'skipped';
  const complete = !!current && (closed || logged >= current.plannedSets);
  const labels = groupLabelsOf(session);
  const su = {
    reps: t('training.live.u.repsShort'),
    kg: t('training.units.kg'),
    s: t('training.units.seconds'),
    m: t('training.units.m'),
  };

  const buzz = (pattern: number | number[] = 8) => {
    if (prefs.vibrate) {
      vibrate(pattern);
    }
  };
  const signal = (count: number) => {
    if (prefs.sound) {
      beep(count);
    }
    buzz(count > 1 ? [200, 100, 200] : 150);
  };

  // End of rest / set timer target: beep + vibrate once
  const restLeft = session.rest ? restRemaining(session.rest, now) : null;
  const restDue =
    !paused &&
    !!session.rest &&
    !session.rest.alerted &&
    restLeft !== null &&
    restLeft <= 0;
  const timerSec = session.setTimer
    ? setTimerElapsed(session.setTimer, now)
    : null;
  const timerDue =
    !paused &&
    !!session.setTimer &&
    !session.setTimer.alerted &&
    session.setTimer.targetSec !== null &&
    (timerSec ?? 0) >= session.setTimer.targetSec;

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

  useEffect(() => {
    update((s) => ensureComboPending(s, measureId));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the combo chain changes
  }, [comboSig, byId]);

  const act = (fn: (s: ILiveSession, at: number) => ILiveSession) => {
    unlockAudio();
    update((s) => fn(s, Date.now()));
  };
  const go = (to: number) => {
    setDir(to >= index ? 'left' : 'right');
    act((s) => goTo(s, to));
  };

  const setLabel = (n: number, total: number) =>
    t('training.live.setOf', { n, total: Math.max(total, n) });

  const openLog = (set: IWorkoutSet) => {
    if (!current) {
      return;
    }
    buzz(12);
    setEditing(null);
    setLog({
      key: `log-${Date.now()}`,
      mode: 'log',
      title: exerciseName(current, byId),
      subtitle: setLabel(logged + 1, planned),
      measurement: measurementOf(current),
      set,
      sequence: current.item.sequence,
    });
    setSheet('log');
  };

  const openEdit = (i: number, setIndex: number) => {
    const e = session.exercises[i];
    const set = e?.item.sets[setIndex];
    if (!e || !set) {
      return;
    }
    setEditing({ index: i, setIndex });
    setLog({
      key: `edit-${i}-${setIndex}-${Date.now()}`,
      mode: 'edit',
      title: exerciseName(e, byId),
      subtitle: t('training.live.editSet', { n: setIndex + 1 }),
      measurement: measurementOf(e),
      set,
      sequence: e.item.sequence,
    });
    setSheet('log');
  };

  const handleDone = () => {
    if (!current) {
      return;
    }
    if (isComboSequence(current.item.sequence)) {
      buzz([10, 40, 18]);
      act((s, at) => {
        let next = s;
        if (s.setTimer && timedStep) {
          const seconds = Math.max(
            1,
            Math.round(setTimerElapsed(s.setTimer, at)),
          );
          const live = s.exercises[s.current];
          const steps = (live?.pending.steps ?? []).map((step, i) =>
            i === timedStep.index
              ? { ...step, [timedStep.field]: seconds }
              : step,
          );
          next = setPendingSteps({ ...s, setTimer: null }, s.current, steps);
        }

        return logSet(next, at);
      });
      setTimedStep(null);

      return;
    }
    const field = timerFieldOf(current);
    if (session.setTimer && field) {
      const seconds = Math.max(
        1,
        Math.round(setTimerElapsed(session.setTimer, Date.now())),
      );
      act((s, at) => stopSetTimer(s, at, field));
      openLog({ ...current.pending, [field]: seconds });

      return;
    }
    openLog(current.pending);
  };

  const confirmLog = (set: IWorkoutSet) => {
    buzz([10, 40, 18]);
    if (editing) {
      const { index: i, setIndex } = editing;
      act((s) => updateSet(s, i, setIndex, set));
      setEditing(null);
    } else {
      setDir(null);
      act((s, at) => logSet(setPending(s, s.current, set), at));
    }
    setSheet(editing ? 'list' : null);
  };

  const deleteEditing = () => {
    if (editing) {
      const { index: i, setIndex } = editing;
      act((s) => deleteSet(s, i, setIndex));
      setEditing(null);
    }
    setSheet('list');
  };

  const openAdd = (groupId?: string) => {
    setAddGroupId(groupId ?? null);
    setSheet('add');
  };

  const handleAdd = (
    exercise: IExercise,
    mode: AddMode,
    groupId?: string | null,
  ) => {
    const previous = session;
    const grouped = mode === 'superset' || mode === 'combo' || !!groupId;
    buzz(12);
    act((s) =>
      addExercise(
        s,
        exercise,
        mode,
        prefs.defaultRest,
        groupId ?? null,
        measureId,
      ),
    );
    setSheet(null);
    setAddGroupId(null);
    toast.success(
      t('training.live.added', { name: exercise.name }),
      grouped
        ? {
            action: {
              label: t('live.undo'),
              onClick: () => setSession(previous),
            },
          }
        : undefined,
    );
  };

  const leftover = incompleteExercises(session);
  const requestFinish = () => {
    setSheet(null);
    if (leftover.length > 0) {
      setSheet('unfinished');

      return;
    }
    setFinishing(true);
  };

  const handleSave = () => {
    setSaving(true);
    const snapshot = session;
    const input = toWorkoutInput(session, Date.now());
    const preview = workoutFromInput(input);
    setSession(null);
    toast.success(t('training.live.saved'));
    navigate(`/workouts/${preview.id}`, { replace: true, state: { preview } });
    void saveWorkout(personId, null, input).catch((error) => {
      if (isQueuedSave(error)) {
        return;
      }
      setSession(snapshot);
      toast.error(error instanceof Error ? error.message : String(error));
    });
  };

  const handleDiscard = () => {
    void removeOutboxMatching('workout', personId, session.id);
    navigate('/workouts');
    setSession(null);
    toast.success(t('training.live.discarded'));
  };

  // Horizontal swipe on the stage browses exercises
  const onStageDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onStageUp = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || session.rest) {
      return;
    }
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const to = index + (dx < 0 ? 1 : -1);
      if (to >= 0 && to < session.exercises.length) {
        buzz(6);
        go(to);
      }
    }
  };

  const mood: Mood = paused
    ? 'paused'
    : finishing
      ? 'done'
      : session.rest
        ? 'rest'
        : complete
          ? 'done'
          : 'active';

  const elapsed = elapsedMs(session, now);

  // What comes after the rest
  const upNext = (() => {
    if (!current) {
      return null;
    }
    if (!complete) {
      return { e: current, setNo: logged + 1 };
    }
    if (nextIndex === null) {
      return null;
    }
    const e = session.exercises[nextIndex];

    return { e, setNo: e.item.sets.length + 1 };
  })();

  const targetText = (e: ILiveExercise): string => {
    if (isComboSequence(e.item.sequence) && e.pending.steps?.length) {
      const stepped = e.pending.steps
        .map((step) =>
          step.reps !== null
            ? String(step.reps)
            : step.holdSeconds !== null
              ? `${step.holdSeconds}s`
              : step.durationSeconds !== null
                ? `${step.durationSeconds}s`
                : EN_DASH,
        )
        .join(' / ');
      const w = e.target?.targetWeightKg ?? e.pending.weightKg;

      return w ? `${stepped} ${MIDDLE_DOT} +${w} kg` : stepped;
    }
    const m = measurementOf(e);
    const tg = e.target;
    const parts: string[] = [];
    if (m === 'hold') {
      const h = tg ? range(tg.targetHoldMin, tg.targetHoldMax) : null;
      const v =
        h ??
        (e.pending.holdSeconds !== null ? String(e.pending.holdSeconds) : null);
      if (v) {
        parts.push(`${v} ${t('training.units.seconds')}`);
      }
    } else {
      const r = tg ? range(tg.targetRepsMin, tg.targetRepsMax) : null;
      const v = r ?? (e.pending.reps !== null ? String(e.pending.reps) : null);
      if (v) {
        parts.push(`${v} ${t('training.live.u.repsShort')}`);
      }
    }
    const w = tg?.targetWeightKg ?? e.pending.weightKg;
    if (w) {
      parts.push(`+${w} kg`);
    }

    return parts.join(` ${MIDDLE_DOT} `);
  };

  // Screens

  const header = (e: ILiveExercise, i: number) => {
    const label = e.item.groupId ? labels.get(e.item.groupId) : null;
    const names =
      e.item.sequence.length > 1 ? e.item.sequence : [e.item.exerciseId];

    return (
      <div className={'text-center'}>
        <div className={'flex items-center justify-center gap-2'}>
          <span className={'lv-caps'}>
            {t('training.live.exerciseOf', {
              n: i + 1,
              total: session.exercises.length,
            })}
          </span>
          {label && (
            <span
              className={
                'rounded-full bg-gradient-to-r from-[var(--lv-violet)] to-[var(--lv-flame)] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase'
              }
            >
              {t('training.live.supersetLabel', { label })}
            </span>
          )}
          {names.length > 1 && (
            <span
              className={
                'rounded-full bg-gradient-to-r from-[var(--lv-ice)] to-[var(--lv-violet)] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase'
              }
            >
              {t('training.live.combo')}
            </span>
          )}
        </div>
        <h1
          className={cn(
            'mt-2 px-2 leading-[1.15] font-semibold tracking-tight text-balance',
            names.length > 1
              ? 'text-[24px]'
              : 'text-[28px] short-landscape:text-[24px]',
          )}
        >
          {names.map((id, k) => {
            const ex = byId.get(id);

            return (
              <span key={`${id}-${k}`}>
                {k > 0 && (
                  <span className={'mx-1.5 text-white/35'}>{RIGHT_ARROW}</span>
                )}
                {ex ? (
                  <ExerciseRefChip
                    byId={byId}
                    exercise={ex}
                    className={
                      'rounded-lg bg-transparent px-0 text-inherit text-white hover:bg-white/5'
                    }
                  />
                ) : (
                  id
                )}
              </span>
            );
          })}
        </h1>
        {e.item.variant && (
          <p className={'mt-1 text-[15px] text-[var(--lv-muted)]'}>
            {e.item.variant}
          </p>
        )}
      </div>
    );
  };

  const activeScreen = (e: ILiveExercise) => {
    const field = timerFieldOf(e);
    const running = !!session.setTimer;
    const holdTarget =
      field === 'holdSeconds'
        ? (e.target?.targetHoldMax ??
          e.target?.targetHoldMin ??
          e.pending.holdSeconds ??
          null)
        : null;
    const last = e.item.sets.at(-1);
    const tg = e.target;
    const weight = tg?.targetWeightKg ?? e.pending.weightKg;
    const repsText =
      (tg ? range(tg.targetRepsMin, tg.targetRepsMax) : null) ??
      (e.pending.reps !== null ? String(e.pending.reps) : null);

    const combo = isComboSequence(e.item.sequence);
    let hero: ReactNode;
    if (combo && (e.pending.steps?.length ?? 0) > 0) {
      hero = (
        <div className={'flex w-full flex-col items-center gap-3'}>
          <ComboStepList
            byId={byId}
            onChange={(steps) => act((s) => setPendingSteps(s, index, steps))}
            runningIndex={timedStep?.index ?? null}
            runningSeconds={timedStep ? timerSec : null}
            steps={e.pending.steps}
            onToggleTimer={(stepIndex, stepField) => {
              if (
                timedStep &&
                session.setTimer &&
                timedStep.index === stepIndex
              ) {
                const seconds = Math.max(
                  1,
                  Math.round(setTimerElapsed(session.setTimer, Date.now())),
                );
                act((s) => {
                  const live = s.exercises[s.current];
                  const steps = (live?.pending.steps ?? []).map((step, i) =>
                    i === stepIndex ? { ...step, [stepField]: seconds } : step,
                  );

                  return {
                    ...setPendingSteps(s, s.current, steps),
                    setTimer: null,
                  };
                });
                setTimedStep(null);

                return;
              }
              setTimedStep({ index: stepIndex, field: stepField });
              act((s, at) =>
                startSetTimer(
                  s,
                  at,
                  e.pending.steps[stepIndex]?.[stepField] ?? null,
                ),
              );
            }}
          />
          <ComboSetPills
            onEdit={(setIndex) => openEdit(index, setIndex)}
            sets={e.item.sets}
          />
        </div>
      );
    } else if (field) {
      const sec = timerSec ?? 0;
      const progress = running
        ? holdTarget
          ? sec / holdTarget
          : (sec % 60) / 60
        : 0;
      const reached = running && holdTarget !== null && sec >= holdTarget;
      hero = (
        <Ring
          className={'short-landscape:-my-12 short-landscape:scale-[0.58]'}
          from={reached ? 'var(--lv-lime)' : undefined}
          progress={reached ? 1 : progress}
          size={232}
          stroke={12}
          to={reached ? '#0ea5e9' : undefined}
        >
          <span className={'lv-caps'}>
            {running
              ? reached
                ? t('training.live.targetReached')
                : field === 'holdSeconds'
                  ? t('training.live.holding')
                  : t('training.live.timing')
              : field === 'holdSeconds'
                ? t('training.live.holdTarget')
                : t('training.live.timed')}
          </span>
          <RollText
            className={'mt-1 text-[64px] leading-none font-extrabold'}
            text={formatClock(running ? Math.floor(sec) : (holdTarget ?? 0))}
          />
          {running && holdTarget !== null && (
            <span className={'lv-num mt-1 text-[14px] text-[var(--lv-muted)]'}>
              {`/ ${formatClock(holdTarget)}`}
            </span>
          )}
        </Ring>
      );
    } else if (repsText) {
      const [lo, hi] = repsText.split(EN_DASH);
      hero = (
        <div className={'relative flex flex-col items-center'}>
          <span aria-hidden className={'lv-halo'} />
          <span
            className={cn(
              'lv-num relative flex items-center leading-[0.9] font-black',
              hi
                ? 'text-[120px] short-landscape:text-[84px]'
                : 'text-[160px] short-landscape:text-[96px]',
            )}
          >
            <span className={'lv-gradient-text'}>{lo}</span>
            {hi && (
              <>
                <span
                  aria-hidden
                  className={
                    'mx-2 h-[0.06em] w-[0.22em] rounded-full bg-white/35'
                  }
                />
                <span className={'lv-gradient-text'}>{hi}</span>
              </>
            )}
          </span>
          <span className={'lv-caps relative mt-2'}>
            {t('training.live.u.reps')}
          </span>
        </div>
      );
    } else {
      hero = (
        <div className={'flex flex-col items-center'}>
          <span
            className={
              'lv-num text-[88px] leading-none font-black text-white/90'
            }
          >
            {logged + 1}
          </span>
          <span className={'lv-caps mt-2'}>{t('training.live.freeSet')}</span>
        </div>
      );
    }

    return (
      <>
        {header(e, index)}
        <div className={'flex flex-col items-center gap-4'}>
          {hero}
          <div className={'flex flex-wrap justify-center gap-2'}>
            {!field && weight ? (
              <span
                className={'lv-pill px-3 py-1 text-[14px]'}
              >{`+${weight} kg`}</span>
            ) : null}
            {tg?.targetRpe != null && (
              <span
                className={'lv-pill px-3 py-1 text-[14px]'}
              >{`RPE ${tg.targetRpe}`}</span>
            )}
          </div>
        </div>
        <div className={'flex flex-col items-center gap-3'}>
          <Dots done={logged} total={planned} />
          <p className={'lv-num text-[14px] text-[var(--lv-muted)]'}>
            {setLabel(logged + 1, planned)}
            {last && (
              <span className={'text-[var(--lv-faint)]'}>
                {` ${MIDDLE_DOT} ${t('training.live.lastSet', {
                  set: setText(last, su),
                })}`}
              </span>
            )}
          </p>
        </div>
      </>
    );
  };

  const activeDock = (e: ILiveExercise) => {
    const field = timerFieldOf(e);
    const running = !!session.setTimer;
    const holdTarget =
      field === 'holdSeconds'
        ? (e.target?.targetHoldMax ??
          e.target?.targetHoldMin ??
          e.pending.holdSeconds ??
          null)
        : null;
    const combo = isComboSequence(e.item.sequence);
    const needsStart = !!field && !running && !combo;

    return (
      <div className={'flex flex-col items-center gap-3'}>
        <div className={'flex items-end justify-center gap-4'}>
          <SideButton
            icon={<SkipForward className={'size-5'} />}
            label={t('training.live.skip')}
            onClick={() => {
              buzz(8);
              setDir('left');
              act((s) => skipExercise(s, index));
            }}
          />
          <div className={'flex flex-col items-center gap-1.5'}>
            {needsStart ? (
              <Orb
                label={t('training.live.startTimer')}
                onPress={() => {
                  buzz(14);
                  act((s, at) => startSetTimer(s, at, holdTarget));
                }}
              >
                <Play className={'size-10 translate-x-0.5 fill-white'} />
              </Orb>
            ) : (
              <Orb label={t('training.live.done')} onPress={handleDone}>
                {running ? (
                  <Square className={'size-8 fill-white'} />
                ) : (
                  <Check className={'size-11'} strokeWidth={3} />
                )}
              </Orb>
            )}
            <span className={'text-[13px] font-semibold'}>
              {needsStart
                ? t('training.live.startTimer')
                : running && !combo
                  ? t('training.live.stopTimer')
                  : combo
                    ? t('training.live.finishSet', { n: logged + 1 })
                    : t('training.live.done')}
            </span>
          </div>
          <SideButton
            icon={<ListOrdered className={'size-5'} />}
            label={t('training.live.queueShort')}
            onClick={() => setSheet('list')}
          />
        </div>
        {needsStart || combo ? (
          <button
            onClick={() => openLog(e.pending)}
            type={'button'}
            className={
              'lv-press h-8 text-[13px] font-medium text-[var(--lv-muted)]'
            }
          >
            {combo
              ? t('training.live.moreOptions')
              : t('training.live.logWithoutTimer')}
          </button>
        ) : (
          <span
            className={
              'flex h-8 items-center gap-1 text-[12px] text-[var(--lv-faint)] lv-breathe'
            }
          >
            <ChevronUp className={'size-3.5'} />
            {t('training.live.swipeHint')}
          </span>
        )}
      </div>
    );
  };

  const restScreen = () => {
    const rest = session.rest!;
    const left = restLeft ?? 0;
    const over = left <= 0;
    const lastEx = session.exercises.findIndex(
      (e) => e.item.id === rest.itemId,
    );
    const lastSet =
      lastEx >= 0
        ? session.exercises[lastEx].item.sets[rest.setIndex]
        : undefined;
    const ring = Math.min(
      300,
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth * 0.72, window.innerHeight * 0.4)
        : 280,
    );

    return (
      <>
        {lastSet ? (
          <button
            onClick={() => openEdit(lastEx, rest.setIndex)}
            type={'button'}
            className={
              'lv-glass lv-press lv-pop mx-auto flex h-10 items-center gap-2 rounded-full pr-4 pl-1.5 text-[14px]'
            }
          >
            <span
              className={
                'grid size-7 place-items-center rounded-full bg-[var(--lv-lime)] text-black'
              }
            >
              <Check className={'size-4'} strokeWidth={3} />
            </span>
            <span className={'lv-num font-semibold'}>
              {`${t('training.live.editSet', { n: rest.setIndex + 1 })} ${MIDDLE_DOT} ${setText(lastSet, su)}`}
            </span>
            <span className={'text-[var(--lv-muted)]'}>
              {t('training.live.edit')}
            </span>
          </button>
        ) : (
          <span />
        )}

        <div className={'flex flex-col items-center gap-5'}>
          <Ring
            className={over ? 'lv-breathe' : undefined}
            from={over ? 'var(--lv-ember)' : undefined}
            progress={over ? 1 : left / Math.max(1, rest.durationSec)}
            size={ring}
            stroke={16}
            to={over ? 'var(--lv-flame)' : undefined}
          >
            <span className={'lv-caps'}>
              {over
                ? t('training.live.restOver')
                : paused
                  ? t('training.live.restPaused')
                  : t('training.live.rest')}
            </span>
            <RollText
              text={formatClock(left)}
              className={cn(
                'mt-1 text-[84px] leading-none font-extrabold',
                over && 'text-[var(--lv-gold)]',
              )}
            />
            <span className={'lv-num mt-1 text-[14px] text-[var(--lv-muted)]'}>
              {`/ ${formatClock(rest.durationSec)}`}
            </span>
          </Ring>
          <div className={'flex gap-3'}>
            <LvPill
              aria-label={t('training.live.restMinus')}
              className={'lv-num w-20'}
              onClick={() => {
                buzz(6);
                act((s, at) => adjustRest(s, -15, at));
              }}
            >
              {`${MINUS}15`}
            </LvPill>
            <LvPill
              aria-label={t('training.live.restPlus')}
              className={'lv-num w-20'}
              onClick={() => {
                buzz(6);
                act((s, at) => adjustRest(s, 15, at));
              }}
            >
              {'+15'}
            </LvPill>
          </div>
        </div>

        {upNext ? (
          <div
            className={
              'lv-glass flex items-center gap-3 rounded-[24px] p-3.5 pl-4'
            }
          >
            <div className={'min-w-0 flex-1'}>
              <p className={'lv-caps'}>{t('training.live.next')}</p>
              <p
                className={
                  'mt-0.5 truncate text-[18px] font-bold tracking-tight'
                }
              >
                {exerciseName(upNext.e, byId)}
              </p>
              <p
                className={'lv-num truncate text-[14px] text-[var(--lv-muted)]'}
              >
                {[
                  setLabel(
                    upNext.setNo,
                    Math.max(upNext.e.plannedSets, upNext.setNo),
                  ),
                  targetText(upNext.e),
                ]
                  .filter(Boolean)
                  .join(` ${MIDDLE_DOT} `)}
              </p>
            </div>
          </div>
        ) : (
          <span />
        )}
      </>
    );
  };

  const restDock = () => (
    <div className={'flex flex-col items-center gap-1'}>
      <Orb
        label={t('training.live.restSkip')}
        onPress={() => {
          buzz(12);
          act(closeRest);
        }}
      >
        <ArrowRight className={'size-10'} strokeWidth={2.6} />
      </Orb>
      <span className={'mt-1 text-[13px] font-semibold'}>
        {(restLeft ?? 0) <= 0
          ? t('training.live.go')
          : t('training.live.restSkip')}
      </span>
    </div>
  );

  const completeScreen = (e: ILiveExercise) => {
    const sets = e.item.sets;
    const reps = sets.reduce(
      (n, x) =>
        n +
        (x.steps?.length
          ? x.steps.reduce((sum, step) => sum + (step.reps ?? 0), 0)
          : (x.reps ?? 0)),
      0,
    );
    const best = Math.max(0, ...sets.map((x) => x.weightKg ?? 0));
    const stats = [
      t('training.live.setsCount', { count: sets.length }),
      reps > 0 ? `${reps} ${t('training.live.u.repsShort')}` : null,
      best > 0 ? `+${best} kg` : null,
    ].filter(Boolean);
    const allDone = nextIndex === null;

    return (
      <>
        <span />
        <div className={'flex flex-col items-center text-center'}>
          <span
            className={
              'lv-pop grid size-28 place-items-center rounded-full bg-gradient-to-br from-[#bbf7d0] via-[var(--lv-lime)] to-[#0ea5e9] text-black shadow-[0_0_80px_-8px_var(--lv-lime)]'
            }
          >
            {allDone ? (
              <Flag className={'size-12'} strokeWidth={2.4} />
            ) : (
              <Check className={'size-14'} strokeWidth={3} />
            )}
          </span>
          <p className={'lv-caps mt-6'}>
            {allDone
              ? t('training.live.allDone')
              : e.status === 'skipped'
                ? t('training.live.skipped')
                : t('training.live.exerciseDone')}
          </p>
          <h1
            className={
              'mt-1 px-4 text-[30px] leading-tight font-extrabold tracking-tight text-balance'
            }
          >
            {exerciseName(e, byId)}
          </h1>
          {sets.length > 0 && (
            <p className={'lv-num mt-2 text-[15px] text-[var(--lv-muted)]'}>
              {stats.join(` ${MIDDLE_DOT} `)}
            </p>
          )}
          <div className={'mt-5 flex flex-wrap justify-center gap-2'}>
            <LvPill
              onClick={() =>
                act((s) => {
                  const x = s.exercises[index];
                  const opened =
                    x.status === 'done' || x.status === 'skipped'
                      ? reopenExercise(s, index)
                      : s;

                  return updateExercise(opened, index, {
                    plannedSets:
                      Math.max(x.plannedSets, x.item.sets.length) + 1,
                  });
                })
              }
            >
              <Plus className={'size-4'} />
              {t('training.live.oneMoreSet')}
            </LvPill>
            <LvPill onClick={() => setSheet('add')}>
              <Plus className={'size-4'} />
              {t('training.live.addShort')}
            </LvPill>
          </div>
        </div>
        {!allDone && upNext ? (
          <div
            className={
              'lv-glass flex items-center gap-3 rounded-[24px] p-3.5 pl-4'
            }
          >
            <div className={'min-w-0 flex-1'}>
              <p className={'lv-caps'}>{t('training.live.next')}</p>
              <p
                className={
                  'mt-0.5 truncate text-[18px] font-bold tracking-tight'
                }
              >
                {exerciseName(upNext.e, byId)}
              </p>
              <p
                className={'lv-num truncate text-[14px] text-[var(--lv-muted)]'}
              >
                {[
                  t('training.live.setsPlanned', {
                    count: upNext.e.plannedSets,
                  }),
                  targetText(upNext.e),
                ]
                  .filter(Boolean)
                  .join(` ${MIDDLE_DOT} `)}
              </p>
            </div>
          </div>
        ) : (
          <span />
        )}
      </>
    );
  };

  const completeDock = () => {
    const allDone = nextIndex === null;

    return (
      <div className={'flex flex-col items-center gap-1'}>
        <Orb
          label={
            allDone
              ? t('training.live.finish')
              : t('training.live.nextExercise')
          }
          onPress={() => {
            buzz(14);
            if (allDone) {
              requestFinish();
            } else {
              setDir('left');
              act((s, at) =>
                closed ? goTo(s, nextIndex) : finishExercise(s, index, at),
              );
            }
          }}
        >
          {allDone ? (
            <Flag className={'size-9'} strokeWidth={2.6} />
          ) : (
            <ArrowRight className={'size-10'} strokeWidth={2.6} />
          )}
        </Orb>
        <span className={'mt-1 text-[13px] font-semibold'}>
          {allDone
            ? t('training.live.finish')
            : t('training.live.nextExercise')}
        </span>
      </div>
    );
  };

  const emptyScreen = () => (
    <>
      <span />
      <div className={'flex flex-col items-center text-center'}>
        <p className={'lv-caps'}>{t('training.live.adHoc')}</p>
        <h1
          className={
            'mt-2 text-[28px] leading-tight font-semibold tracking-tight'
          }
        >
          {t('training.live.emptyTitle')}
        </h1>
        <p className={'mt-2 max-w-[280px] text-[15px] text-[var(--lv-muted)]'}>
          {t('training.live.emptyHint')}
        </p>
      </div>
      <span />
    </>
  );

  const emptyDock = () => (
    <div className={'flex flex-col items-center gap-1'}>
      <Orb label={t('training.live.addExercise')} onPress={() => openAdd()}>
        <Plus className={'size-11'} strokeWidth={2.6} />
      </Orb>
      <span className={'mt-1 text-[13px] font-semibold'}>
        {t('training.live.addExercise')}
      </span>
    </div>
  );

  const state = !current
    ? 'empty'
    : session.rest
      ? 'rest'
      : complete
        ? 'complete'
        : 'active';
  const stage =
    state === 'empty'
      ? emptyScreen()
      : state === 'rest'
        ? restScreen()
        : state === 'complete'
          ? completeScreen(current!)
          : activeScreen(current!);
  const dock =
    state === 'empty'
      ? emptyDock()
      : state === 'rest'
        ? restDock()
        : state === 'complete'
          ? completeDock()
          : activeDock(current!);
  const stageKey = `${state}-${current?.item.id ?? ''}${state === 'rest' ? `-${session.rest?.startedAt}` : ''}`;
  const anim =
    dir && state !== 'rest'
      ? dir === 'left'
        ? 'lv-slide-left'
        : 'lv-slide-right'
      : 'lv-screen-in';

  return (
    <div
      className={'lv-root fixed inset-0 z-40 flex h-dvh flex-col'}
      data-mood={mood}
      onPointerDown={unlockAudio}
    >
      <div aria-hidden className={'lv-ambient'} />

      {finishing ? (
        <FinishScreen
          byId={byId}
          now={now}
          onBack={() => setFinishing(false)}
          onChange={(values) => update((s) => ({ ...s, ...values }))}
          onSave={() => void handleSave()}
          saving={saving}
          session={session}
        />
      ) : (
        <>
          <header
            className={'shrink-0 pt-[max(env(safe-area-inset-top),10px)]'}
          >
            <div
              className={'flex items-center justify-between gap-2 px-4 pb-3'}
            >
              <LvIconButton
                aria-label={t('training.live.minimize')}
                onClick={() => navigate('/workouts')}
              >
                <ChevronDown className={'size-5'} />
              </LvIconButton>
              <button
                type={'button'}
                aria-label={
                  paused ? t('training.live.resume') : t('training.live.pause')
                }
                className={
                  'lv-glass lv-press flex h-11 items-center gap-2 rounded-full px-4'
                }
                onClick={() => {
                  buzz(10);
                  act(paused ? resumeSession : pauseSession);
                }}
              >
                <span
                  className={cn(
                    'size-2 rounded-full',
                    paused
                      ? 'bg-[var(--lv-gold)]'
                      : 'lv-blink bg-[var(--lv-danger)] shadow-[0_0_8px_var(--lv-danger)]',
                  )}
                />
                <span className={'lv-num text-[17px] font-semibold'}>
                  {formatElapsed(elapsed)}
                </span>
                {paused ? (
                  <Play className={'size-3.5 fill-current'} />
                ) : (
                  <Pause className={'size-3.5 fill-current opacity-60'} />
                )}
              </button>
              <LvIconButton
                aria-label={t('training.live.menu')}
                onClick={() => setSheet('menu')}
              >
                <Ellipsis className={'size-5'} />
              </LvIconButton>
            </div>
            {session.exercises.length > 0 && <Segments session={session} />}
          </header>

          <div
            className={
              'relative mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col short-landscape:max-w-3xl short-landscape:flex-row'
            }
          >
            <main
              key={stageKey}
              onPointerDown={onStageDown}
              onPointerUp={onStageUp}
              className={cn(
                'flex min-h-0 flex-1 touch-pan-y flex-col justify-between gap-4 overflow-y-auto px-5 pt-6 pb-2',
                anim,
              )}
            >
              {stage}
            </main>
            <footer
              className={
                'shrink-0 px-5 pt-2 pb-[max(env(safe-area-inset-bottom),18px)] short-landscape:flex short-landscape:w-64 short-landscape:items-center short-landscape:justify-center'
              }
            >
              {dock}
            </footer>

            {paused && (
              <div
                className={
                  'lv-screen-in absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-black/55 backdrop-blur-xl'
                }
              >
                <p className={'lv-caps'}>{t('training.live.paused')}</p>
                <RollText
                  className={'text-[72px] leading-none font-extrabold'}
                  text={formatElapsed(elapsed)}
                />
                <p
                  className={
                    'max-w-[260px] text-center text-[14px] text-[var(--lv-muted)]'
                  }
                >
                  {t('training.live.pausedNotice')}
                </p>
                <Orb
                  label={t('training.live.resume')}
                  onPress={() => act(resumeSession)}
                >
                  <Play className={'size-10 translate-x-0.5 fill-white'} />
                </Orb>
              </div>
            )}
          </div>
        </>
      )}

      <LogSheet
        byId={byId}
        onClose={() => setSheet(editing ? 'list' : null)}
        onConfirm={confirmLog}
        onDelete={deleteEditing}
        onStep={() => buzz(4)}
        open={sheet === 'log'}
        state={log}
      />
      <ExercisesSheet
        act={act}
        byId={byId}
        elapsed={formatElapsed(elapsed)}
        onAdd={openAdd}
        onClose={() => setSheet(null)}
        onEditSet={openEdit}
        open={sheet === 'list'}
        session={session}
        onGo={(i) => {
          go(i);
          setSheet(null);
        }}
      />
      <AddSheet
        exercises={exercises}
        hasCurrent={!!current}
        key={addGroupId ?? 'add'}
        onPick={handleAdd}
        open={sheet === 'add'}
        targetGroupId={addGroupId}
        fromPlan={session.exercises
          .filter((item) => item.target)
          .map((item) => byId.get(item.item.exerciseId))
          .filter((item): item is IExercise => !!item)}
        onClose={() => {
          setSheet(null);
          setAddGroupId(null);
        }}
        recent={[...session.exercises]
          .reverse()
          .map((item) => byId.get(item.item.exerciseId))
          .filter((item): item is IExercise => !!item)}
      />
      <UnfinishedSheet
        names={leftover.map(({ exercise }) => exerciseName(exercise, byId))}
        onClose={() => setSheet(null)}
        open={sheet === 'unfinished'}
        onRemove={() => {
          act(removeIncomplete);
          setSheet(null);
          setFinishing(true);
        }}
        onSkip={() => {
          act(skipIncomplete);
          setSheet(null);
          setFinishing(true);
        }}
      />
      <MenuSheet
        elapsedMs={elapsed}
        onAdd={() => openAdd()}
        onClose={() => setSheet(null)}
        onDiscard={() => setSheet('discard')}
        onFinish={requestFinish}
        onList={() => setSheet('list')}
        onVibrate={(v) => updatePrefs({ vibrate: v })}
        open={sheet === 'menu'}
        paused={paused}
        sound={prefs.sound}
        vibrate={canVibrate() ? prefs.vibrate : null}
        wakeNote={!wake.supported}
        onPause={() => {
          act(paused ? resumeSession : pauseSession);
          setSheet(null);
        }}
        onSound={(sound) => {
          unlockAudio();
          updatePrefs({ sound });
        }}
      />
      <ConfirmSheet
        body={t('training.live.discardConfirm')}
        cancel={t('training.live.keepGoing')}
        confirm={t('training.live.discard')}
        onClose={() => setSheet(null)}
        onConfirm={handleDiscard}
        open={sheet === 'discard'}
        title={t('training.live.discardTitle')}
      />
    </div>
  );
};
