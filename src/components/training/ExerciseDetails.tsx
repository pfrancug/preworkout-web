import type { ExerciseDetailsProps } from './types';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ExerciseAliasesEditor } from './ExerciseAliasesEditor';
import { ExerciseBadges } from './ExerciseBadges';
import { ProgressionChain } from './ProgressionChain';

/** Read-only details of one exercise with edit / delete actions. */
export const ExerciseDetails = ({
  exercise,
  byId,
  exercises,
  onNavigate,
  onEdit,
  onDelete,
}: ExerciseDetailsProps) => {
  const { t } = useTranslation();
  const tags = [...exercise.muscles, ...exercise.equipment];

  return (
    <Card>
      <CardHeader className={'gap-2'}>
        <div className={'flex items-start justify-between gap-2'}>
          <CardTitle className={'text-xl'}>{exercise.name}</CardTitle>

          <div className={'flex gap-1'}>
            <Button
              aria-label={t('training.exercises.edit')}
              onClick={onEdit}
              size={'icon'}
              variant={'ghost'}
            >
              <Pencil className={'h-4 w-4'} />
            </Button>

            {exercise.isCustom && (
              <Button
                aria-label={t('common.delete')}
                className={'text-destructive'}
                onClick={onDelete}
                size={'icon'}
                variant={'ghost'}
              >
                <Trash2 className={'h-4 w-4'} />
              </Button>
            )}
          </div>
        </div>

        <div className={'flex flex-wrap gap-1'}>
          <ExerciseBadges showMeasurement exercise={exercise} />
          {exercise.isCustom && (
            <Badge variant={'outline'}>{t('training.exercises.custom')}</Badge>
          )}
          {exercise.archived && (
            <Badge variant={'outline'}>
              {t('training.exercises.archived')}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className={'space-y-4 text-sm'}>
        {exercise.description && (
          <p className={'whitespace-pre-line'}>{exercise.description}</p>
        )}

        {tags.length > 0 && (
          <div className={'flex flex-wrap gap-1'}>
            {tags.map((tag) => (
              <Badge key={tag} variant={'secondary'}>
                {tag}
              </Badge>
            ))}
          </div>
        )}

        {(exercise.prevExerciseId || exercise.nextExerciseId) && (
          <div className={'space-y-1'}>
            <p className={'font-medium'}>{t('training.exercises.chain')}</p>
            <ProgressionChain
              byId={byId}
              exercise={exercise}
              onNavigate={onNavigate}
            />
          </div>
        )}

        {exercise.variants.length > 0 && (
          <div className={'space-y-1'}>
            <p className={'font-medium'}>{t('training.fields.variants')}</p>
            <ol
              className={'list-decimal space-y-0.5 pl-5 text-muted-foreground'}
            >
              {exercise.variants.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ol>
          </div>
        )}

        <ExerciseAliasesEditor
          exercise={exercise}
          exercises={exercises}
          key={exercise.id}
        />

        {exercise.links.length > 0 && (
          <div className={'space-y-1'}>
            <p className={'font-medium'}>{t('training.exercises.links')}</p>
            {exercise.links.map((link) => (
              <a
                href={link.url}
                key={link.url}
                rel={'noreferrer'}
                target={'_blank'}
                className={
                  'flex items-center gap-1 text-primary hover:underline'
                }
              >
                <ExternalLink className={'h-3.5 w-3.5'} />
                {`${link.source}: ${link.type}`}
              </a>
            ))}
          </div>
        )}

        <p className={'text-xs text-muted-foreground'}>
          {`${t('training.exercises.source')}: ${exercise.source}`}
          {exercise.sourceLicense && ` (${exercise.sourceLicense})`}
        </p>
      </CardContent>
    </Card>
  );
};
