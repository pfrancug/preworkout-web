import type { TermTextProps } from './types';

import { Fragment } from 'react';

import { TermTooltip } from './TermTooltip';

const TERM_RE = /\b(RPE|RIR)\b/;

/** Plain text with every "RPE" / "RIR" turned into an explaining tooltip. */
export const TermText = ({ text }: TermTextProps) => (
  <>
    {text.split(/\b(RPE|RIR)\b/).map((part, i) =>
      TERM_RE.test(part) ? (
        <TermTooltip key={i} term={part === 'RPE' ? 'rpe' : 'rir'}>
          {part}
        </TermTooltip>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    )}
  </>
);
