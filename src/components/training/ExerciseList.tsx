import type { ExerciseListProps } from './types';
import type { IExercise } from '@lib/api';

import { Input } from '@components/ui/input';
import { ScrollArea } from '@components/ui/scroll-area';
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
import { useExerciseSearch } from '@hooks/useExerciseSearch';
import { matchesExercise } from '@lib/training';
import { cn } from '@lib/utils';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  datasetForExercise,
  EXERCISE_DATASETS,
} from '../../../shared/exerciseTokens';
import { ExerciseBadges } from './ExerciseBadges';
import { ExerciseMuscleTags } from './ExerciseMuscleTags';

/** One compact row: name truncates; badges stay on the same line; meta is a consistent extra column/line. */
const ExerciseListRow = ({ exercise }: { exercise: IExercise }) => (
  <div
    className={
      'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 sm:grid-cols-[minmax(8rem,1.2fr)_minmax(0,1fr)_auto]'
    }
  >
    <span className={'col-start-1 min-w-0 truncate text-sm font-medium'}>
      {exercise.name}
    </span>

    <ExerciseMuscleTags
      compact
      exercise={exercise}
      className={'col-start-1 min-w-0 sm:col-start-2 sm:row-start-1'}
    />

    <ExerciseBadges
      compact
      className={'col-start-2 row-start-1 sm:col-start-3'}
      exercise={exercise}
    />
  </div>
);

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
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(NONE_VALUE);
  const [difficulty, setDifficulty] = useState(NONE_VALUE);
  const [modality, setModality] = useState(NONE_VALUE);
  const [dataset, setDataset] = useState(NONE_VALUE);
  /** Ranked FTS5 ids; null = empty query or not ready (client filter). */
  const rankedIds = useExerciseSearch(query);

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

        <Select onValueChange={setDataset} value={dataset}>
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

      <ScrollArea className={'min-h-0 min-w-0 flex-1 rounded-md border'}>
        {filtered.length === 0 ? (
          <p className={'p-4 text-sm text-muted-foreground'}>
            {t('training.picker.noResults')}
          </p>
        ) : (
          <ul className={'divide-y'}>
            {filtered.map((exercise) => (
              <li key={exercise.id}>
                <div
                  onClick={() => onSelect(exercise)}
                  role={'button'}
                  tabIndex={0}
                  className={cn(
                    'flex w-full min-w-0 cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-accent',
                    exercise.id === selectedId && 'bg-accent',
                  )}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(exercise);
                    }
                  }}
                >
                  <ExerciseListRow exercise={exercise} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
};
