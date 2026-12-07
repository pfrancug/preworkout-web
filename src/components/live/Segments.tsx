import type { ILiveSession } from '@lib/live/session';

import { cn } from '@lib/utils';

/** Thin story-style progress: one segment per exercise. */
export const Segments = ({ session }: { session: ILiveSession }) => (
  <div className={'flex gap-1 px-5'}>
    {session.exercises.map((e, i) => {
      const planned = Math.max(e.plannedSets, e.item.sets.length, 1);
      const fill =
        e.status === 'done' || e.status === 'skipped'
          ? 1
          : e.item.sets.length / planned;

      return (
        <span
          key={e.item.id}
          className={
            'relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/12'
          }
        >
          <span
            className={cn(
              'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-[var(--lv-spring)]',
              e.status === 'skipped'
                ? 'bg-white/25'
                : i === session.current
                  ? 'bg-gradient-to-r from-[var(--lv-glow)] to-[var(--lv-glow-2)] shadow-[0_0_8px_var(--lv-glow)]'
                  : 'bg-white/80',
            )}
            style={{
              width: `${Math.max(fill, i === session.current ? 0.06 : 0) * 100}%`,
            }}
          />
        </span>
      );
    })}
  </div>
);
