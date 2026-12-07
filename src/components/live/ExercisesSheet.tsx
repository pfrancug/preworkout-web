import type { ExercisesSheetProps } from './types';
import type { ILiveSession } from '@lib/live/session';
import type { ReactNode } from 'react';

import { MIDDLE_DOT } from '@constants/display';
import {
  liveBlocks,
  moveExercise as move,
  removeExercise as remove,
  reopenExercise as reopen,
  skipExercise as skip,
  splitCombo,
  splitGroup,
  ungroupExercise as ungroup,
  updateExercise,
} from '@lib/live/session';
import { cn } from '@lib/utils';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Minus,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatClock } from './format';
import { exerciseName, groupLabelsOf, setText } from './names';
import { SheetHeader } from './SheetHeader';
import { LvIconButton, LvPill, LvSheet, Ring } from './ui';

/** The whole workout as a list: grouped supersets, reorder, split, skip. */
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
  const blocks = liveBlocks(session);

  const renderRow = (i: number, inGroup: boolean) => {
    const e = session.exercises[i];
    const id = e.item.id;
    const isOpen = expanded === id;
    const isCurrent = i === session.current;
    const logged = e.item.sets.length;
    const planned = Math.max(e.plannedSets, logged);
    const status = e.status;
    const pa = (fn: (s: ILiveSession, at?: number) => ILiveSession) => act(fn);

    return (
      <div
        key={id}
        className={cn(
          'overflow-hidden transition-colors',
          !inGroup && 'lv-glass rounded-[16px]',
          isCurrent &&
            (inGroup
              ? 'bg-[color-mix(in_srgb,var(--lv-ember)_12%,transparent)]'
              : 'border-[color-mix(in_srgb,var(--lv-ember)_45%,transparent)] bg-[color-mix(in_srgb,var(--lv-ember)_8%,transparent)]'),
        )}
      >
        <div className={'flex items-center gap-1 pr-1.5'}>
          <button
            onClick={() => setExpanded(isOpen ? null : id)}
            type={'button'}
            className={
              'flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left'
            }
          >
            {status === 'done' ? (
              <span
                className={
                  'grid size-8 shrink-0 place-items-center rounded-full bg-[var(--lv-lime)] text-black'
                }
              >
                <Check className={'size-4'} strokeWidth={3} />
              </span>
            ) : status === 'skipped' ? (
              <span
                className={
                  'grid size-8 shrink-0 place-items-center rounded-full bg-white/8 text-white/50'
                }
              >
                <SkipForward className={'size-3.5'} />
              </span>
            ) : (
              <Ring
                animate={false}
                progress={planned ? logged / planned : 0}
                size={32}
                stroke={3}
              >
                <span className={'lv-num text-[10px] font-bold'}>
                  {`${logged}/${planned}`}
                </span>
              </Ring>
            )}
            <span className={'min-w-0 flex-1'}>
              <span className={'flex min-w-0 items-center gap-1.5'}>
                {e.item.sequence.length > 1 && (
                  <span
                    className={
                      'shrink-0 rounded-md bg-[var(--lv-ice)]/20 px-1.5 text-[10px] font-bold text-[var(--lv-ice)]'
                    }
                  >
                    {t('training.live.combo')}
                  </span>
                )}
                <span
                  className={cn(
                    'truncate text-[15px] font-medium',
                    status === 'skipped' && 'text-white/45 line-through',
                  )}
                >
                  {exerciseName(e, byId)}
                </span>
              </span>
              <span
                className={
                  'lv-num mt-0.5 block truncate text-[12px] text-[var(--lv-muted)]'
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
          <LvIconButton
            aria-label={t('training.live.moveUp')}
            disabled={i === 0}
            onClick={() => pa((s) => move(s, i, -1))}
            size={30}
          >
            <ArrowUp className={'size-3.5'} />
          </LvIconButton>
          <LvIconButton
            aria-label={t('training.live.moveDown')}
            disabled={i === last}
            onClick={() => pa((s) => move(s, i, 1))}
            size={30}
          >
            <ArrowDown className={'size-3.5'} />
          </LvIconButton>
        </div>

        {isOpen && (
          <div className={'lv-screen-in space-y-2.5 px-3 pb-3'}>
            {logged > 0 && (
              <div className={'flex flex-wrap gap-1.5'}>
                {e.item.sets.map((x, si) => (
                  <LvPill
                    className={'h-9 px-2.5 text-[13px]'}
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
            <div className={'flex flex-wrap gap-1.5'}>
              {!isCurrent && status !== 'done' && status !== 'skipped' && (
                <LvPill on onClick={() => onGo(i)}>
                  <Play className={'size-3.5'} />
                  {t('training.live.goHere')}
                </LvPill>
              )}
              {status === 'done' || status === 'skipped' ? (
                <LvPill onClick={() => pa((s) => reopen(s, i))}>
                  <RotateCcw className={'size-3.5'} />
                  {t('training.live.reopen')}
                </LvPill>
              ) : (
                <LvPill onClick={() => pa((s) => skip(s, i))}>
                  <SkipForward className={'size-3.5'} />
                  {t('training.live.skip')}
                </LvPill>
              )}
              {e.item.groupId && (
                <LvPill onClick={() => pa((s) => ungroup(s, i))}>
                  <Unlink className={'size-3.5'} />
                  {t('live.pullFromSuperset')}
                </LvPill>
              )}
              {e.item.sequence.length > 1 && (
                <LvPill onClick={() => pa((s) => splitCombo(s, i))}>
                  <Unlink className={'size-3.5'} />
                  {t('live.splitCombo')}
                </LvPill>
              )}
            </div>
            <div className={'flex flex-wrap items-center gap-1.5'}>
              <Stepper
                onPlus={() => pa((s) => planSets(s, i, e.plannedSets + 1))}
                label={t('training.live.plannedSetsShort', {
                  count: e.plannedSets,
                })}
                onMinus={() =>
                  pa((s) =>
                    planSets(s, i, Math.max(logged, 1, e.plannedSets - 1)),
                  )
                }
              />
              <Stepper
                icon={<Timer className={'size-3.5 text-[var(--lv-muted)]'} />}
                label={formatClock(e.restSeconds)}
                onPlus={() => pa((s) => restSet(s, i, e.restSeconds + 15))}
                onMinus={() =>
                  pa((s) => restSet(s, i, Math.max(0, e.restSeconds - 15)))
                }
              />
            </div>
            <div className={'flex flex-wrap gap-1.5'}>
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
                <Trash2 className={'size-3.5'} />
                {armed === id
                  ? t('training.live.removeConfirm')
                  : t('training.live.remove')}
              </LvPill>
            </div>
          </div>
        )}
      </div>
    );
  };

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
      <div className={'lv-scroll min-h-0 flex-1 space-y-2 px-4 pb-4'}>
        {blocks.map((block) => {
          if (block.type === 'single') {
            return renderRow(block.index, false);
          }
          const label = labels.get(block.groupId) ?? '';

          return (
            <div
              key={block.groupId}
              className={
                'overflow-hidden rounded-[16px] border-l-2 border-[var(--lv-violet)] bg-white/[0.045]'
              }
            >
              <div
                className={
                  'flex items-center justify-between gap-2 px-3 py-1.5'
                }
              >
                <span className={'lv-caps text-[10px] text-[#c4b5fd]'}>
                  {t('training.live.supersetLabel', { label })}
                </span>
                <button
                  onClick={() => act((s) => splitGroup(s, block.groupId))}
                  type={'button'}
                  className={
                    'lv-press text-[12px] font-semibold text-[#c4b5fd]'
                  }
                >
                  {t('live.splitSuperset')}
                </button>
              </div>
              <div className={'divide-y divide-white/6'}>
                {block.indices.map((i) => renderRow(i, true))}
              </div>
              <button
                onClick={() => onAdd(block.groupId)}
                type={'button'}
                className={
                  'lv-press flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] font-medium text-[var(--lv-muted)]'
                }
              >
                <Plus className={'size-3.5'} />
                {t('live.addToSuperset')}
              </button>
            </div>
          );
        })}
        {session.exercises.length === 0 && (
          <p className={'py-10 text-center text-[15px] text-[var(--lv-muted)]'}>
            {t('training.live.emptyHint')}
          </p>
        )}
      </div>
      <div className={'shrink-0 px-4 pt-1'}>
        <button
          onClick={() => onAdd()}
          type={'button'}
          className={
            'lv-press flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-white/90'
          }
        >
          <Plus className={'size-4'} strokeWidth={2.5} />
          {t('training.live.addExercise')}
        </button>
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
