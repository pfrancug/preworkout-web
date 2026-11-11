import type { DraftKind } from '@lib/api';

import { hasLocalDraft } from '@hooks/useEditorDraft';
import { loadDraft } from '@lib/api';
import { useEffect, useState } from 'react';

/** True when the editor has unsaved changes for this item (local or server copy). */
export const useDraftExists = (
  personId: string,
  kind: DraftKind,
  key: string | null,
): boolean => {
  const [server, setServer] = useState(false);
  const local = !!key && hasLocalDraft(personId, kind, key);

  useEffect(() => {
    if (!key || local) {
      return;
    }
    let cancelled = false;
    loadDraft(personId, kind, key)
      .then((d) => !cancelled && setServer(!!d))
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [personId, kind, key, local]);

  return local || server;
};
