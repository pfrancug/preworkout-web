import type { ExerciseDataset } from '../../../shared/exerciseTokens';
import type { ExerciseListProps } from './types';
import type { IExercise } from '@lib/api';
import type { KeyboardEvent } from 'react';

import { Input } from '@components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import {
  EXERCISE_CATEGORIES,
  EXERCISE_DIFFICULTIES,
  EXERCISE_MODALITIES,
  NONE_VALUE,
} from '@constants/training';
import { useSettings } from '@contexts/useSettings';
import { useExerciseSearch } from '@hooks/useExerciseSearch';
import { matchesExercise } from '@lib/training';
import { cn } from '@lib/utils';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Search } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  datasetForExercise,
  EXERCISE_DATASETS,
} from '../../../shared/exerciseTokens';
import { ExerciseBadges } from './ExerciseBadges';
import { ExerciseMuscleTags } from './ExerciseMuscleTags';

/** Approximate two-line compact row (name + chips). Measured per row when mounted. */
const ROW_ESTIMATE = 58;

const ExerciseListRow = memo(({ exercise }: { exercise: IExercise }) => (
  <div className={'flex min-w-0 flex-col gap-0.5'}>
    <div className={'flex min-w-0 items-center gap-2'}>
      <span className={'min-w-0 truncate text-sm font-medium'}>
        {exercise.name}
      </span>
      <ExerciseBadges compact className={'shrink-0'} exercise={exercise} />
    </div>

    <ExerciseMuscleTags compact className={'min-w-0'} exercise={exercise} />
  </div>
));
ExerciseListRow.displayName = 'ExerciseListRow';

const ExerciseListItem = memo(
  ({
    exercise,
    selected,
    onSelect,
  }: {
    exercise: IExercise;
    selected: boolean;
    onSelect: (exercise: IExercise) => void;
  }) => {
    const handleSelect = () => onSelect(exercise);
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(exercise);
      }
    };

    return (
      <div
        onClick={handleSelect}
        onKeyDown={handleKeyDown}
        role={'button'}
        tabIndex={0}
        className={cn(
          'flex w-full min-w-0 cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-accent',
          selected && 'bg-accent',
        )}
      >
        <ExerciseListRow exercise={exercise} />
      </div>
    );
  },
);
ExerciseListItem.displayName = 'ExerciseListItem';

/** Searchable, filterable exercise list (picker dialog + library page). */
export const ExerciseList = ({
  exercises,
  selectedId,
  onSelect,
  showArchived = false,
  toolbar,
  className,
}: ExerciseListProps) => {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(NONE_VALUE);
  const [difficulty, setDifficulty] = useState(NONE_VALUE);
  const [modality, setModality] = useState(NONE_VALUE);
  const [dataset, setDataset] = useState(NONE_VALUE);
  /** Once the user changes the dataset, a late settings load must not override it. */
  const datasetTouchedRef = useRef(false);
  const storedCollections = settings.exerciseCollections ?? [];
  const storedDataset =
    storedCollections.length === 1
      ? (storedCollections[0] ?? NONE_VALUE)
      : NONE_VALUE;

  useEffect(() => {
    if (!datasetTouchedRef.current) {
      setDataset(storedDataset);
    }
  }, [storedDataset]);

  const handleDatasetChange = async (value: string) => {
    datasetTouchedRef.current = true;
    const previousDataset = dataset;
    const exerciseCollections: ExerciseDataset[] =
      value === NONE_VALUE ? [] : [value as ExerciseDataset];
    setDataset(value);
    try {
      await saveSettings({ ...settings, exerciseCollections });
    } catch {
      setDataset(previousDataset);
    }
  };
  /** Ranked FTS5 ids; null = empty query or not ready (client filter). */
  const rankedIds = useExerciseSearch(query);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const keep = (e: IExercise) =>
      (showArchived || !e.archived) &&
      (modality === NONE_VALUE || e.modality === modality) &&
      (category === NONE_VALUE || e.category === category) &&
      (difficulty === NONE_VALUE || e.difficulty === difficulty) &&
      (dataset === NONE_VALUE || datasetForExercise(e) === dataset);
    if (rankedIds) {
      const local = new Map(exercises.map((e) => [e.id, e]));

      return rankedIds
        .map((id) => local.get(id))
        .filter((e): e is IExercise => e !== undefined && keep(e));
    }

    return exercises.filter((e) => keep(e) && matchesExercise(e, query));
  }, [
    exercises,
    showArchived,
    modality,
    category,
    difficulty,
    dataset,
    query,
    rankedIds,
  ]);

  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 8,
    getItemKey: (index) => filtered[index]?.id ?? index,
  });

  const selectTriggerClass =
    'min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate';

  return (
    <div className={cn('@container flex min-h-0 flex-col gap-3', className)}>
      <div className={'relative'}>
        <Search
          className={
            'pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground'
          }
        />

        <Input
          autoFocus
          className={'pl-8'}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('training.picker.search')}
          value={query}
        />
      </div>

      <div className={'grid grid-cols-2 gap-2 @min-[32rem]:grid-cols-4'}>
        <Select onValueChange={setModality} value={modality}>
          <SelectTrigger
            aria-label={t('training.fields.modality')}
            className={selectTriggerClass}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value={NONE_VALUE}>
              {t('training.picker.allModalities')}
            </SelectItem>

            {EXERCISE_MODALITIES.map((m) => (
              <SelectItem key={m} value={m}>
                {t(`training.modality.${m}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select onValueChange={setCategory} value={category}>
          <SelectTrigger
            aria-label={t('training.fields.category')}
            className={selectTriggerClass}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value={NONE_VALUE}>
              {t('training.picker.allCategories')}
            </SelectItem>

            {EXERCISE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {t(`training.categories.${c}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select onValueChange={setDifficulty} value={difficulty}>
          <SelectTrigger
            aria-label={t('training.fields.difficulty')}
            className={selectTriggerClass}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value={NONE_VALUE}>
              {t('training.picker.allDifficulties')}
            </SelectItem>

            {EXERCISE_DIFFICULTIES.map((d) => (
              <SelectItem key={d} value={d}>
                {t(`training.difficulty.${d}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select onValueChange={handleDatasetChange} value={dataset}>
          <SelectTrigger
            aria-label={t('training.fields.dataset')}
            className={selectTriggerClass}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value={NONE_VALUE}>
              {t('training.picker.allDatasets')}
            </SelectItem>

            {EXERCISE_DATASETS.map((value) => (
              <SelectItem key={value} value={value}>
                {t(`training.datasets.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        className={
          'flex items-center justify-between gap-2 text-xs text-muted-foreground'
        }
      >
        <span>{t('training.picker.count', { count: filtered.length })}</span>
        {toolbar}
      </div>

      {filtered.length === 0 ? (
        <div className={'min-h-0 min-w-0 flex-1 rounded-md border'}>
          <p className={'p-4 text-sm text-muted-foreground'}>
            {t('training.picker.noResults')}
          </p>
        </div>
      ) : (
        <div
          className={'min-h-0 min-w-0 flex-1 overflow-y-auto rounded-md border'}
          ref={scrollRef}
        >
          <div
            className={'relative w-full'}
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const exercise = filtered[item.index];
              if (!exercise) {
                return null;
              }

              return (
                <div
                  className={'absolute top-0 left-0 w-full border-b'}
                  data-index={item.index}
                  key={exercise.id}
                  ref={virtualizer.measureElement}
                  style={{ transform: `translateY(${item.start}px)` }}
                >
                  <ExerciseListItem
                    exercise={exercise}
                    onSelect={onSelect}
                    selected={exercise.id === selectedId}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
