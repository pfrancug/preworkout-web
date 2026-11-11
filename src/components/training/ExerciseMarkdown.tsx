import type { ExerciseMarkdownProps } from './types';
import type { Components } from 'streamdown';

import { useExerciseRefs } from '@hooks/useExerciseRefs';
import { EXERCISE_HREF_PREFIX } from '@lib/exerciseRefs';
import { useMemo } from 'react';
import { Streamdown } from 'streamdown';

import { ExerciseRefChip } from './ExerciseRefChip';

/**
 * AI markdown (reports, chat) with [[Exercise]] references rendered as
 * highlighted library names with a details tooltip.
 */
export const ExerciseMarkdown = ({
  text,
  streaming,
}: ExerciseMarkdownProps) => {
  const { markdown, byId } = useExerciseRefs(text);

  const components = useMemo<Components>(
    () => ({
      a: ({ href, children }) => {
        if (href?.startsWith(EXERCISE_HREF_PREFIX)) {
          const exercise = byId.get(
            decodeURIComponent(href.slice(EXERCISE_HREF_PREFIX.length)),
          );

          return exercise ? (
            <ExerciseRefChip byId={byId} exercise={exercise} />
          ) : (
            <span>{children}</span>
          );
        }

        return (
          <a
            className={'text-primary underline underline-offset-2'}
            href={href}
            rel={'noreferrer'}
            target={'_blank'}
          >
            {children}
          </a>
        );
      },
    }),
    [byId],
  );

  return (
    <Streamdown
      caret={streaming ? 'block' : undefined}
      components={components}
      isAnimating={streaming}
      mode={streaming ? 'streaming' : 'static'}
    >
      {markdown}
    </Streamdown>
  );
};
