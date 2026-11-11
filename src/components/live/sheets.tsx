import type { IExercise } from '@lib/api';
import type { AddMode, ILiveSession } from '@lib/live/session';
import type { ReactNode } from 'react';

import { MIDDLE_DOT } from '@constants/display';
import { useExerciseSearch } from '@hooks/useExerciseSearch';
import {
  moveExercise as move,
  removeExercise as remove,
  reopenExercise as reopen,
  skipExercise as skip,
  ungroupExercise as ungroup,
  updateExercise,
} from '@lib/live/session';
import { matchesExercise } from '@lib/training';
import { cn } from '@lib/utils';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CornerDownRight,
  Flag,
  ListOrdered,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Smartphone,
  Timer,
  Trash2,
  Unlink,
  Volume2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatClock, formatElapsed } from './format';
import { exerciseName, groupLabelsOf, setText } from './names';
import { LvCta, LvIconButton, LvPill, LvSheet, LvSwitch, Ring } from './ui';

const SheetHeader = ({
  title,
  sub,
  onClose,
  closeLabel,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  closeLabel: string;
}) => (
  <div className={'flex shrink-0 items-start justify-between gap-3 px-5 pb-3'}>
    <div className={'min-w-0'}>
      <h2 className={'text-[26px] leading-tight font-bold tracking-tight'}>
        {title}
      </h2>
      {sub && (
        <p className={'lv-num mt-0.5 text-[14px] text-[var(--lv-muted)]'}>
          {sub}
        </p>
      )}
    </div>
    <LvIconButton aria-label={closeLabel} onClick={onClose} size={34}>
      <X className={'size-4'} strokeWidth={2.5} />
    </LvIconButton>
  </div>
);

interface ExercisesSheetProps {
  open: boolean;
  onClose: () => void;
  session: ILiveSession;
  byId: Map<string, IExercise>;
  elapsed: string;
  act: (fn: (s: ILiveSession, at: number) => ILiveSession) => void;
  onGo: (index: number) => void;
  onEditSet: (index: number, setIndex: number) => void;
  onAdd: () => void;
}

/** The whole workout as a list: jump, reorder, skip, edit logged sets. */
export const ExercisesSheet = ({
  open,
  onClose,
  session,
  byId,
  elapsed,
  act,
  onGo,
  onEditSet,
  onAdd,
}: ExercisesSheetProps) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const labels = groupLabelsOf(session);
  const su = {
    reps: t('training.live.u.repsShort'),
    kg: t('training.units.kg'),
    s: t('training.units.seconds'),
    m: t('training.units.m'),
  };
  const sets = session.exercises.reduce((n, e) => n + e.item.sets.length, 0);
  const last = session.exercises.length - 1;

  return (
    <LvSheet
      tall
      label={t('training.live.queue')}
      onClose={onClose}
      open={open}
    >
      <SheetHeader
        closeLabel={t('training.live.close')}
        onClose={onClose}
        title={t('training.live.queue')}
        sub={`${elapsed} ${MIDDLE_DOT} ${t('training.live.setsCount', {
          count: sets,
        })}`}
      />
      <div className={'lv-scroll min-h-0 flex-1 space-y-2.5 px-4 pb-4'}>
        {session.exercises.map((e, i) => {
          const id = e.item.id;
          const isOpen = expanded === id;
          const isCurrent = i === session.current;
          const logged = e.item.sets.length;
          const planned = Math.max(e.plannedSets, logged);
          const label = e.item.groupId ? labels.get(e.item.groupId) : null;
          const status = e.status;
          const pa = (fn: (s: ILiveSession, at: number) => ILiveSession) =>
            act(fn);

          return (
            <div
              key={id}
              className={cn(
                'lv-glass overflow-hidden rounded-[22px] transition-colors',
                isCurrent &&
                  'border-[color-mix(in_srgb,var(--lv-ember)_55%,transparent)] bg-[color-mix(in_srgb,var(--lv-ember)_10%,transparent)]',
              )}
            >
              <button
                onClick={() => setExpanded(isOpen ? null : id)}
                type={'button'}
                className={
                  'flex w-full items-center gap-3 px-3.5 py-3 text-left'
                }
              >
                {status === 'done' ? (
                  <span
                    className={
                      'grid size-10 shrink-0 place-items-center rounded-full bg-[var(--lv-lime)] text-black'
                    }
                  >
                    <Check className={'size-5'} strokeWidth={3} />
                  </span>
                ) : status === 'skipped' ? (
                  <span
                    className={
                      'grid size-10 shrink-0 place-items-center rounded-full bg-white/8 text-white/50'
                    }
                  >
                    <SkipForward className={'size-4'} />
                  </span>
                ) : (
                  <Ring
                    animate={false}
                    progress={planned ? logged / planned : 0}
                    size={40}
                    stroke={4}
                  >
                    <span className={'lv-num text-[11px] font-bold'}>
                      {`${logged}/${planned}`}
                    </span>
                  </Ring>
                )}
                <span className={'min-w-0 flex-1'}>
                  <span className={'flex items-center gap-1.5'}>
                    {label && (
                      <span
                        className={
                          'rounded-md bg-[var(--lv-violet)]/30 px-1.5 text-[11px] font-bold text-[#c4b5fd]'
                        }
                      >
                        {label}
                      </span>
                    )}
                    {e.item.sequence.length > 1 && (
                      <span
                        className={
                          'rounded-md bg-[var(--lv-ice)]/20 px-1.5 text-[11px] font-bold text-[var(--lv-ice)]'
                        }
                      >
                        {t('training.live.combo')}
                      </span>
                    )}
                    <span
                      className={cn(
                        'truncate text-[16px] font-semibold',
                        status === 'skipped' && 'text-white/45 line-through',
                      )}
                    >
                      {exerciseName(e, byId)}
                    </span>
                  </span>
                  <span
                    className={
                      'lv-num mt-0.5 block truncate text-[13px] text-[var(--lv-muted)]'
                    }
                  >
                    {logged > 0
                      ? e.item.sets.map((x) => setText(x, su)).join(', ')
                      : t('training.live.setsPlanned', {
                          count: e.plannedSets,
                        })}
                  </span>
                </span>
              </button>

              {isOpen && (
                <div className={'lv-screen-in space-y-3 px-3.5 pb-3.5'}>
                  {logged > 0 && (
                    <div className={'flex flex-wrap gap-2'}>
                      {e.item.sets.map((x, si) => (
                        <LvPill
                          className={'h-10 px-3 text-[14px]'}
                          key={si}
                          onClick={() => onEditSet(i, si)}
                        >
                          <span
                            className={
                              'lv-num grid size-5 place-items-center rounded-full bg-white/10 text-[11px] text-[var(--lv-muted)]'
                            }
                          >
                            {si + 1}
                          </span>
                          <span className={'lv-num'}>{setText(x, su)}</span>
                        </LvPill>
                      ))}
                    </div>
                  )}
                  <div className={'flex flex-wrap gap-2'}>
                    {!isCurrent &&
                      status !== 'done' &&
                      status !== 'skipped' && (
                        <LvPill on onClick={() => onGo(i)}>
                          <Play className={'size-4'} />
                          {t('training.live.goHere')}
                        </LvPill>
                      )}
                    {status === 'done' || status === 'skipped' ? (
                      <LvPill onClick={() => pa((s) => reopen(s, i))}>
                        <RotateCcw className={'size-4'} />
                        {t('training.live.reopen')}
                      </LvPill>
                    ) : (
                      <LvPill onClick={() => pa((s) => skip(s, i))}>
                        <SkipForward className={'size-4'} />
                        {t('training.live.skip')}
                      </LvPill>
                    )}
                    <LvIconButton
                      aria-label={t('training.live.moveUp')}
                      disabled={i === 0}
                      onClick={() => pa((s) => move(s, i, -1))}
                    >
                      <ArrowUp className={'size-4'} />
                    </LvIconButton>
                    <LvIconButton
                      aria-label={t('training.live.moveDown')}
                      disabled={i === last}
                      onClick={() => pa((s) => move(s, i, 1))}
                    >
                      <ArrowDown className={'size-4'} />
                    </LvIconButton>
                  </div>
                  <div className={'flex flex-wrap items-center gap-2'}>
                    <Stepper
                      label={t('training.live.plannedSetsShort', {
                        count: e.plannedSets,
                      })}
                      onMinus={() =>
                        pa((s) =>
                          planSets(
                            s,
                            i,
                            Math.max(logged, 1, e.plannedSets - 1),
                          ),
                        )
                      }
                      onPlus={() =>
                        pa((s) => planSets(s, i, e.plannedSets + 1))
                      }
                    />
                    <Stepper
                      label={formatClock(e.restSeconds)}
                      icon={
                        <Timer className={'size-3.5 text-[var(--lv-muted)]'} />
                      }
                      onMinus={() =>
                        pa((s) =>
                          restSet(s, i, Math.max(0, e.restSeconds - 15)),
                        )
                      }
                      onPlus={() =>
                        pa((s) => restSet(s, i, e.restSeconds + 15))
                      }
                    />
                  </div>
                  <div className={'flex flex-wrap gap-2'}>
                    {e.item.groupId && (
                      <LvPill onClick={() => pa((s) => ungroup(s, i))}>
                        <Unlink className={'size-4'} />
                        {t('training.live.ungroup')}
                      </LvPill>
                    )}
                    <LvPill
                      className={'text-[var(--lv-danger)]'}
                      on={armed === id}
                      onClick={() => {
                        if (logged > 0 && armed !== id) {
                          setArmed(id);

                          return;
                        }
                        setArmed(null);
                        pa((s) => remove(s, i));
                      }}
                    >
                      <Trash2 className={'size-4'} />
                      {armed === id
                        ? t('training.live.removeConfirm')
                        : t('training.live.remove')}
                    </LvPill>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {session.exercises.length === 0 && (
          <p className={'py-10 text-center text-[15px] text-[var(--lv-muted)]'}>
            {t('training.live.emptyHint')}
          </p>
        )}
      </div>
      <div className={'shrink-0 px-4 pt-2'}>
        <LvCta onClick={onAdd}>
          <Plus className={'size-5'} strokeWidth={3} />
          {t('training.live.addExercise')}
        </LvCta>
      </div>
    </LvSheet>
  );
};

const Stepper = ({
  icon,
  label,
  onMinus,
  onPlus,
}: {
  icon?: ReactNode;
  label: string;
  onMinus: () => void;
  onPlus: () => void;
}) => (
  <span className={'lv-pill inline-flex h-11 items-center gap-1 px-1'}>
    <button
      aria-label={`${label} -`}
      className={'lv-press grid size-9 place-items-center rounded-full'}
      onClick={onMinus}
      type={'button'}
    >
      <Minus className={'size-4'} />
    </button>
    <span className={'lv-num flex items-center gap-1 px-1 text-[14px]'}>
      {icon}
      {label}
    </span>
    <button
      aria-label={`${label} +`}
      className={'lv-press grid size-9 place-items-center rounded-full'}
      onClick={onPlus}
      type={'button'}
    >
      <Plus className={'size-4'} />
    </button>
  </span>
);

const planSets = (s: ILiveSession, i: number, plannedSets: number) =>
  updateExercise(s, i, { plannedSets });
const restSet = (s: ILiveSession, i: number, restSeconds: number) =>
  updateExercise(s, i, { restSeconds });

const ADD_MODES: AddMode[] = ['end', 'next', 'superset', 'combo'];

interface AddSheetProps {
  open: boolean;
  onClose: () => void;
  exercises: IExercise[];
  hasCurrent: boolean;
  onPick: (exercise: IExercise, mode: AddMode) => void;
}

/** Search and add an exercise mid-workout (typo-tolerant server ranking). */
export const AddSheet = ({
  open,
  onClose,
  exercises,
  hasCurrent,
  onPick,
}: AddSheetProps) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<AddMode>('end');
  const ranked = useExerciseSearch(query);
  const results = useMemo(() => {
    const live = exercises.filter((e) => !e.archived);
    if (ranked) {
      const local = new Map(live.map((e) => [e.id, e]));

      return ranked
        .map((id) => local.get(id))
        .filter((e): e is IExercise => !!e)
        .slice(0, 40);
    }

    return live.filter((e) => matchesExercise(e, query)).slice(0, 40);
  }, [exercises, query, ranked]);
  const modes = hasCurrent ? ADD_MODES : (['end'] as AddMode[]);

  return (
    <LvSheet
      tall
      label={t('training.live.addExercise')}
      onClose={onClose}
      open={open}
    >
      <SheetHeader
        closeLabel={t('training.live.close')}
        onClose={onClose}
        title={t('training.live.addExercise')}
      />
      <div className={'shrink-0 space-y-3 px-4 pb-3'}>
        <label
          className={'lv-glass flex h-12 items-center gap-2 rounded-2xl px-3.5'}
        >
          <Search className={'size-5 text-white/45'} />
          <input
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('training.live.searchPlaceholder')}
            type={'search'}
            value={query}
            className={
              'min-w-0 flex-1 bg-transparent text-[17px] text-white outline-none placeholder:text-white/35'
            }
          />
        </label>
        {modes.length > 1 && (
          <div className={'lv-scroll -mx-4 flex gap-2 overflow-x-auto px-4'}>
            {modes.map((m) => (
              <LvPill
                className={'h-9 shrink-0 px-3.5 text-[13px]'}
                key={m}
                on={mode === m}
                onClick={() => setMode(m)}
              >
                {t(`training.live.addModeShort.${m}`)}
              </LvPill>
            ))}
          </div>
        )}
      </div>
      <div className={'lv-scroll min-h-0 flex-1 px-4'}>
        {results.map((e) => (
          <button
            key={e.id}
            type={'button'}
            className={
              'lv-press flex w-full items-center gap-3 border-b border-white/6 py-3 text-left'
            }
            onClick={() => {
              onPick(e, mode);
              setQuery('');
            }}
          >
            <span className={'min-w-0 flex-1'}>
              <span className={'block truncate text-[16px] font-medium'}>
                {e.name}
              </span>
              <span
                className={'block truncate text-[13px] text-[var(--lv-muted)]'}
              >
                {[
                  t(`training.categories.${e.category}`),
                  e.muscles.slice(0, 2).join(', '),
                ]
                  .filter(Boolean)
                  .join(` ${MIDDLE_DOT} `)}
              </span>
            </span>
            {mode === 'end' ? (
              <Plus className={'size-5 text-[var(--lv-ember)]'} />
            ) : (
              <CornerDownRight className={'size-5 text-[var(--lv-ember)]'} />
            )}
          </button>
        ))}
        {results.length === 0 && (
          <p className={'py-10 text-center text-[15px] text-[var(--lv-muted)]'}>
            {t('training.live.noResults')}
          </p>
        )}
      </div>
    </LvSheet>
  );
};

const Row = ({
  icon,
  label,
  onClick,
  right,
  tone,
}: {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  right?: ReactNode;
  tone?: 'danger' | 'good';
}) => (
  <div
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    className={cn(
      'flex min-h-14 w-full items-center gap-3 px-4 text-left text-[17px]',
      onClick && 'lv-press cursor-pointer active:bg-white/5',
      tone === 'danger' && 'text-[var(--lv-danger)]',
      tone === 'good' && 'text-[var(--lv-lime)]',
    )}
    onKeyDown={(e) =>
      onClick && (e.key === 'Enter' || e.key === ' ') && onClick()
    }
  >
    <span className={'grid size-8 place-items-center rounded-[9px] bg-white/8'}>
      {icon}
    </span>
    <span className={'min-w-0 flex-1'}>{label}</span>
    {right}
  </div>
);

const Group = ({ children }: { children: ReactNode }) => (
  <div
    className={
      'divide-y divide-white/6 overflow-hidden rounded-[20px] bg-white/[0.06]'
    }
  >
    {children}
  </div>
);

interface MenuSheetProps {
  open: boolean;
  onClose: () => void;
  paused: boolean;
  elapsedMs: number;
  onPause: () => void;
  onAdd: () => void;
  onList: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  sound: boolean;
  vibrate: boolean | null;
  onSound: (v: boolean) => void;
  onVibrate: (v: boolean) => void;
  wakeNote: boolean;
}

/** iOS-style action sheet: pause, add, list, feedback toggles, finish, discard. */
export const MenuSheet = (p: MenuSheetProps) => {
  const { t } = useTranslation();

  return (
    <LvSheet label={t('training.live.menu')} onClose={p.onClose} open={p.open}>
      <div className={'space-y-3 px-4'}>
        <p className={'lv-caps text-center'}>
          {`${t('training.live.title')} ${MIDDLE_DOT} ${formatElapsed(p.elapsedMs)}`}
        </p>
        <Group>
          <Row
            onClick={p.onPause}
            icon={
              p.paused ? (
                <Play className={'size-4'} />
              ) : (
                <Pause className={'size-4'} />
              )
            }
            label={
              p.paused ? t('training.live.resume') : t('training.live.pause')
            }
          />
          <Row
            icon={<Plus className={'size-4'} />}
            label={t('training.live.addExercise')}
            onClick={p.onAdd}
          />
          <Row
            icon={<ListOrdered className={'size-4'} />}
            label={t('training.live.queueOpen')}
            onClick={p.onList}
          />
        </Group>
        <Group>
          <Row
            icon={<Volume2 className={'size-4'} />}
            label={t('training.live.sound')}
            right={
              <LvSwitch
                checked={p.sound}
                label={t('training.live.sound')}
                onChange={p.onSound}
              />
            }
          />
          {p.vibrate !== null && (
            <Row
              icon={<Smartphone className={'size-4'} />}
              label={t('training.live.vibration')}
              right={
                <LvSwitch
                  checked={p.vibrate}
                  label={t('training.live.vibration')}
                  onChange={p.onVibrate}
                />
              }
            />
          )}
        </Group>
        {p.wakeNote && (
          <p className={'px-2 text-[12px] leading-snug text-[var(--lv-faint)]'}>
            {t('training.live.wakeLockUnavailable')}
          </p>
        )}
        <Group>
          <Row
            icon={<Flag className={'size-4'} />}
            label={t('training.live.finish')}
            onClick={p.onFinish}
            tone={'good'}
          />
          <Row
            icon={<Trash2 className={'size-4'} />}
            label={t('training.live.discard')}
            onClick={p.onDiscard}
            tone={'danger'}
          />
        </Group>
      </div>
    </LvSheet>
  );
};

/** Destructive confirm in the same visual language. */
export const ConfirmSheet = ({
  open,
  onClose,
  title,
  body,
  confirm,
  onConfirm,
  cancel,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirm: string;
  onConfirm: () => void;
  cancel: string;
}) => (
  <LvSheet label={title} onClose={onClose} open={open}>
    <div className={'px-6 pt-2 text-center'}>
      <span
        className={
          'mx-auto grid size-16 place-items-center rounded-full bg-[var(--lv-danger)]/15 text-[var(--lv-danger)]'
        }
      >
        <Trash2 className={'size-7'} />
      </span>
      <h2 className={'mt-4 text-[22px] font-bold tracking-tight'}>{title}</h2>
      <p className={'mt-2 text-[15px] text-[var(--lv-muted)]'}>{body}</p>
      <button
        onClick={onConfirm}
        type={'button'}
        className={
          'lv-press mt-6 h-[56px] w-full rounded-full bg-[var(--lv-danger)] text-[17px] font-semibold text-white'
        }
      >
        {confirm}
      </button>
      <button
        onClick={onClose}
        type={'button'}
        className={
          'lv-press mt-2 h-12 w-full rounded-full text-[17px] font-semibold'
        }
      >
        {cancel}
      </button>
    </div>
  </LvSheet>
);
