import type { ExerciseLinksProps } from './types';

import { exampleSearchUrl } from '@lib/exerciseLinks';
import { cn } from '@lib/utils';
import { ExternalLink, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Example links of an exercise (pages, images, GIFs from the library). With no
 * links: a YouTube search for the canonical name.
 */
export const ExerciseLinks = ({
  exercise,
  limit,
  className,
}: ExerciseLinksProps) => {
  const { t } = useTranslation();
  const links = limit ? exercise.links.slice(0, limit) : exercise.links;
  const more = exercise.links.length - links.length;
  const linkClass =
    'flex items-center gap-1 text-primary underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none';

  return (
    <div className={cn('space-y-0.5', className)}>
      {links.map((link) => (
        <a
          className={linkClass}
          href={link.url}
          key={link.url}
          rel={'noreferrer'}
          target={'_blank'}
        >
          <ExternalLink className={'h-3.5 w-3.5 shrink-0'} />
          <span className={'truncate'}>
            {`${link.source}: ${t(`training.exerciseCard.linkType.${link.type}`, { defaultValue: link.type })}`}
          </span>
        </a>
      ))}

      {more > 0 && (
        <p className={'text-xs text-muted-foreground'}>
          {t('training.exerciseCard.moreLinks', { count: more })}
        </p>
      )}

      {exercise.links.length === 0 && (
        <a
          className={linkClass}
          href={exampleSearchUrl(exercise.name)}
          rel={'noreferrer'}
          target={'_blank'}
        >
          <Search className={'h-3.5 w-3.5 shrink-0'} />
          {t('training.exerciseCard.searchExamples')}
        </a>
      )}
    </div>
  );
};
