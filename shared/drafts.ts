/** Editors with drafts: the plan editor and the workout log. */
export const DRAFT_KINDS = ['plan', 'workout'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

/** Saved editor state; `updatedAt` is the time of the change (ISO), newer wins. */
export interface IDraft<T = unknown> {
  kind: DraftKind;
  key: string;
  data: T;
  updatedAt: string;
}

/** Plan / workout id or `new...`; also used in localStorage keys. */
export const DRAFT_KEY_RE = /^[\w:.-]{1,200}$/;
