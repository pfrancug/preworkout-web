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

import { ExerciseBadges } from './ExerciseBadges';
import { ProgressionChain } from './ProgressionChain';

/** Searchable, filterable exercise list (picker dialog + library page). */
export const ExerciseList = ({
  exercises,
  byId,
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
  /** Ranked FTS5 ids; null = empty query or not ready (client filter). */
  const rankedIds = useExerciseSearch(query);

  const filtered = useMemo(() => {
    const keep = (e: IExercise) =>
      (showArchived || !e.archived) &&
      (modality === NONE_VALUE || e.modality === modality) &&
      (category === NONE_VALUE || e.category === category) &&
      (difficulty === NONE_VALUE || e.difficulty === difficulty);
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
    query,
    rankedIds,
  ]);

  return (
    <div className={cn('flex min-h-0 flex-col gap-3', className)}>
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

      <div className={'grid grid-cols-3 gap-2'}>
        <Select onValueChange={setModality} value={modality}>
          <SelectTrigger aria-label={t('training.fields.modality')}>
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
          <SelectTrigger aria-label={t('training.fields.category')}>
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
          <SelectTrigger aria-label={t('training.fields.difficulty')}>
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
      </div>

      <div
        className={
          'flex items-center justify-between gap-2 text-xs text-muted-foreground'
        }
      >
        <span>{t('training.picker.count', { count: filtered.length })}</span>
        {toolbar}
      </div>

      <ScrollArea className={'min-h-0 flex-1 rounded-md border'}>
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
                    'flex w-full cursor-pointer flex-col gap-1 px-3 py-2 text-left transition-colors hover:bg-accent',
                    exercise.id === selectedId && 'bg-accent',
                  )}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(exercise);
                    }
                  }}
                >
                  <div
                    className={
                      'flex flex-wrap items-center justify-between gap-2'
                    }
                  >
                    <span className={'text-sm font-medium'}>
                      {exercise.name}
                    </span>

                    <ExerciseBadges exercise={exercise} />
                  </div>

                  <ProgressionChain byId={byId} exercise={exercise} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
};
