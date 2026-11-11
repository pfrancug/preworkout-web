import type { ExerciseAliasesEditorProps } from './types';
import type { AliasProblem } from '@lib/exerciseAliases';
import type { FormEvent } from 'react';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { setExerciseAliases } from '@lib/api';
import { aliasProblem } from '@lib/exerciseAliases';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

/** Alternative names of an exercise: add / remove, validated against the library. */
export const ExerciseAliasesEditor = ({
  exercise,
  exercises,
}: ExerciseAliasesEditorProps) => {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<AliasProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (aliases: string[]) => {
    setBusy(true);
    try {
      await setExerciseAliases(exercise.id, aliases);
      toast.success(t('training.exercises.aliases.saved'));

      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));

      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const alias = value.replace(/\s+/g, ' ').trim();
    const found = aliasProblem(exercises, exercise, alias);
    setProblem(found);
    if (found) {
      return;
    }
    if (await save([...exercise.aliases, alias])) {
      setValue('');
    }
  };

  const message =
    problem &&
    (problem.reason === 'taken'
      ? t('training.exercises.aliases.taken', { name: problem.name })
      : t(`training.exercises.aliases.${problem.reason}`));

  return (
    <div className={'space-y-2'}>
      <div>
        <p className={'font-medium'}>{t('training.exercises.aliases.title')}</p>
        <p className={'text-xs text-muted-foreground'}>
          {t('training.exercises.aliases.hint')}
        </p>
      </div>

      {exercise.aliases.length > 0 ? (
        <div className={'flex flex-wrap gap-1'}>
          {exercise.aliases.map((alias) => (
            <Badge className={'gap-1 pr-1'} key={alias} variant={'outline'}>
              {alias}
              <button
                disabled={busy}
                type={'button'}
                aria-label={t('training.exercises.aliases.remove', {
                  alias,
                })}
                className={
                  'rounded-sm opacity-60 hover:opacity-100 disabled:opacity-30'
                }
                onClick={() =>
                  void save(exercise.aliases.filter((a) => a !== alias))
                }
              >
                <X className={'h-3 w-3'} />
              </button>
            </Badge>
          ))}
        </div>
      ) : (
        <p className={'text-xs text-muted-foreground'}>
          {t('training.exercises.aliases.none')}
        </p>
      )}

      <form className={'flex gap-2'} onSubmit={(e) => void add(e)}>
        <Input
          aria-invalid={!!problem}
          aria-label={t('training.exercises.aliases.add')}
          className={'h-8'}
          maxLength={80}
          placeholder={t('training.exercises.aliases.placeholder')}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setProblem(null);
          }}
        />
        <Button
          disabled={busy || !value.trim()}
          size={'sm'}
          type={'submit'}
          variant={'outline'}
        >
          <Plus className={'h-4 w-4'} />
          {t('training.exercises.aliases.add')}
        </Button>
      </form>

      {message && <p className={'text-xs text-destructive'}>{message}</p>}
    </div>
  );
};
