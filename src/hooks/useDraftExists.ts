import type { DraftKind } from '@lib/api';

import { hasLocalDraft } from '@hooks/useEditorDraft';

/** True when this browser has unsaved local changes for this editor item. */
export const useDraftExists = (
  personId: string,
  kind: DraftKind,
  key: string | null,
): boolean => !!key && hasLocalDraft(personId, kind, key);
