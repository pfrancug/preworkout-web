import type { IAiJob, IAiJobKind, IAiJobStatus } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { loadAiJobs } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

const POLL_MS = 2500;

/** Running / recently completed AI jobs; polls while the tab is visible. */
export const useAiJobs = (kind?: IAiJobKind) => {
  const { activePersonId } = useActivePerson();
  const [jobs, setJobs] = useState<IAiJob[]>([]);

  const refresh = useCallback(async () => {
    const status: IAiJobStatus[] = ['pending', 'running', 'done', 'error'];
    const list = await loadAiJobs(activePersonId, {
      kind,
      status,
    }).catch(() => []);
    const filtered = list;
    // Keep only recent finished jobs (last 15 minutes) plus anything active.
    const cutoff = Date.now() - 15 * 60 * 1000;
    setJobs(
      filtered.filter((job) => {
        if (job.status === 'pending' || job.status === 'running') {
          return true;
        }
        const at = Date.parse(job.updatedAt);

        return Number.isFinite(at) && at >= cutoff;
      }),
    );
  }, [activePersonId, kind]);

  useEffect(() => {
    const start = window.setTimeout(() => void refresh(), 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, POLL_MS);

    return () => {
      window.clearTimeout(start);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [refresh]);

  const active = jobs.filter(
    (job) => job.status === 'pending' || job.status === 'running',
  );

  return { jobs, active, refresh };
};
