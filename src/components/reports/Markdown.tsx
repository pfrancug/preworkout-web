import type { MarkdownProps } from './types';

import { Streamdown } from 'streamdown';

/** Model markdown (same rendering as the chat). */
export const Markdown = ({ text, streaming = false }: MarkdownProps) => (
  <div
    className={
      'prose prose-sm dark:prose-invert max-w-full break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto'
    }
  >
    <Streamdown
      caret={streaming ? 'block' : undefined}
      isAnimating={streaming}
      mode={streaming ? 'streaming' : 'static'}
    >
      {text}
    </Streamdown>
  </div>
);
