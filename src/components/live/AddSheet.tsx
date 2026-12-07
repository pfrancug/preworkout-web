import type { AddSheetProps } from './types';
import type { IExercise } from '@lib/api';
import type { AddMode } from '@lib/live/session';

import { MIDDLE_DOT } from '@constants/display';
import { useExerciseSearch } from '@hooks/useExerciseSearch';
import { matchesExercise } from '@lib/training';
import { CornerDownRight, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SheetHeader } from './SheetHeader';
import { LvPill, LvSheet } from './ui';

const ADD_MODES: AddMode[] = ['end', 'next', 'superset', 'combo'];

const uniqueById = (list: IExercise[]): IExercise[] => {
  const seen = new Set<string>();

  return list.filter((e) => {
    if (seen.has(e.id) || e.archived) {
      return false;
    }
    seen.add(e.id);

    return true;
  });
};

/** Search and add an exercise mid-workout (recent and plan first). */
export const AddSheet = ({
  open,
  onClose,
  exercises,
  recent,
  fromPlan,
  hasCurrent,
  targetGroupId,
  onPick,
}: AddSheetProps) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<AddMode>(targetGroupId ? 'superset' : 'end');
  const ranked = useExerciseSearch(query);
  const browsing = query.trim().length === 0;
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
  const modes: AddMode[] = targetGroupId
    ? ['superset']
    : hasCurrent
      ? ADD_MODES
      : ['end'];
  const browse = uniqueById(exercises).slice(0, 24);

  const pick = (exercise: IExercise) => {
    onPick(exercise, mode, targetGroupId);
    setQuery('');
  };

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
        title={
          targetGroupId
            ? t('live.addToSuperset')
            : t('training.live.addExercise')
        }
      />
      <div className={'shrink-0 space-y-2.5 px-4 pb-2'}>
        <label
          className={'lv-glass flex h-11 items-center gap-2 rounded-2xl px-3.5'}
        >
          <Search className={'size-4 text-white/45'} />
          <input
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('training.live.searchPlaceholder')}
            type={'search'}
            value={query}
            className={
              'min-w-0 flex-1 bg-transparent text-[16px] text-white outline-none placeholder:text-white/35'
            }
          />
        </label>
        {modes.length > 1 && (
          <div className={'lv-scroll -mx-4 flex gap-1.5 overflow-x-auto px-4'}>
            {modes.map((m) => (
              <LvPill
                className={'h-8 shrink-0 px-3 text-[12px]'}
                key={m}
                on={mode === m}
                onClick={() => setMode(m)}
              >
                {t(`training.live.addModeShort.${m}`)}
              </LvPill>
            ))}
          </div>
        )}
        {targetGroupId && (
          <p className={'text-[12px] text-[var(--lv-muted)]'}>
            {t('live.addToSupersetHint')}
          </p>
        )}
      </div>
      <div className={'lv-scroll min-h-0 flex-1 px-4'}>
        {browsing ? (
          <>
            <AddSection
              items={uniqueById(recent)}
              mode={mode}
              onPick={pick}
              title={t('live.recentExercises')}
            />
            <AddSection
              items={uniqueById(fromPlan)}
              mode={mode}
              onPick={pick}
              title={t('training.live.fromPlan')}
            />
            <AddSection
              items={browse}
              mode={mode}
              onPick={pick}
              title={t('live.allExercises')}
            />
          </>
        ) : results.length === 0 ? (
          <p className={'py-10 text-center text-[15px] text-[var(--lv-muted)]'}>
            {t('training.live.noResults')}
          </p>
        ) : (
          results.map((e) => (
            <AddRow exercise={e} key={e.id} mode={mode} onPick={pick} />
          ))
        )}
      </div>
    </LvSheet>
  );
};

const AddSection = ({
  title,
  items,
  mode,
  onPick,
}: {
  title: string;
  items: IExercise[];
  mode: AddMode;
  onPick: (exercise: IExercise) => void;
}) =>
  items.length === 0 ? null : (
    <div className={'pb-3'}>
      <p className={'lv-caps px-1 pb-1.5 text-[10px]'}>{title}</p>
      {items.map((e) => (
        <AddRow exercise={e} key={e.id} mode={mode} onPick={onPick} />
      ))}
    </div>
  );

const AddRow = ({
  exercise,
  mode,
  onPick,
}: {
  exercise: IExercise;
  mode: AddMode;
  onPick: (exercise: IExercise) => void;
}) => {
  const { t } = useTranslation();

  return (
    <button
      onClick={() => onPick(exercise)}
      type={'button'}
      className={
        'lv-press flex w-full items-center gap-3 border-b border-white/6 py-2.5 text-left'
      }
    >
      <span className={'min-w-0 flex-1'}>
        <span className={'block truncate text-[15px] font-medium'}>
          {exercise.name}
        </span>
        <span className={'block truncate text-[12px] text-[var(--lv-muted)]'}>
          {[
            t(`training.categories.${exercise.category}`),
            exercise.muscles.slice(0, 2).join(', '),
          ]
            .filter(Boolean)
            .join(` ${MIDDLE_DOT} `)}
        </span>
      </span>
      {mode === 'end' ? (
        <Plus className={'size-4 text-[var(--lv-ember)]'} />
      ) : (
        <CornerDownRight className={'size-4 text-[var(--lv-ember)]'} />
      )}
    </button>
  );
};
