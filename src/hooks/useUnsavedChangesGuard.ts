import type { UnsavedChangesGuard } from './types';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

/**
 * Warns before leaving an editor with unsaved changes: the browser prompt on
 * reload / close, and `blocker` (state 'blocked') for in-app navigation.
 * `allowNext()` lets the next navigation through (after save / delete).
 */
export const useUnsavedChangesGuard = (dirty: boolean): UnsavedChangesGuard => {
  const dirtyRef = useRef(dirty);
  const allowRef = useRef(false);
  useLayoutEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allowRef.current) {
      allowRef.current = false;

      return false;
    }

    return (
      dirtyRef.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search)
    );
  });

  return {
    blocker,
    allowNext: () => {
      allowRef.current = true;
    },
  };
};
