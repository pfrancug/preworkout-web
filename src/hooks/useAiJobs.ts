import type { IAiJob, IAiJobKind, IAiJobStatus } from '@lib/api';

import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { loadAiJobs } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

const POLL_MS = 2500;

/** Running / recently completed AI jobs. Polls only while a job is active. */
export const useAiJobs = (kind?: IAiJobKind) => {
  const { activePersonId } = useActivePerson();
  const [jobs, setJobs] = useState<IAiJob[]>([]);

  const refresh = useCallback(async () => {
    if (!AI_ENABLED) {
      return;
    }
    const status: IAiJobStatus[] = ['pending', 'running', 'done', 'error'];
    const list = await loadAiJobs(activePersonId, {
      kind,
      status,
    }).catch(() => []);
    // Keep only recent finished jobs (last 15 minutes) plus anything active.
    const cutoff = Date.now() - 15 * 60 * 1000;
    setJobs(
      list.filter((job) => {
        if (job.status === 'pending' || job.status === 'running') {
          return true;
        }
        const at = Date.parse(job.updatedAt);

        return Number.isFinite(at) && at >= cutoff;
      }),
    );
  }, [activePersonId, kind]);

  const hasActive = jobs.some(
    (job) => job.status === 'pending' || job.status === 'running',
  );

  useEffect(() => {
    if (!AI_ENABLED) {
      return;
    }
    const start = window.setTimeout(() => void refresh(), 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(start);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!hasActive) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [hasActive, refresh]);

  const active = jobs.filter(
    (job) => job.status === 'pending' || job.status === 'running',
  );

  return {
    jobs: AI_ENABLED ? jobs : [],
    active: AI_ENABLED ? active : [],
    refresh,
  };
};
