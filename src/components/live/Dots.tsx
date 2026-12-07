import { cn } from '@lib/utils';

/** Set progress dots: done, current (wide, glowing), to go. */
export const Dots = ({ done, total }: { done: number; total: number }) => (
  <div className={'flex items-center justify-center gap-1.5'}>
    {Array.from({ length: Math.max(total, done) }, (_, i) => (
      <span
        key={i}
        className={cn(
          'h-2 rounded-full transition-all duration-500 ease-[var(--lv-spring)]',
          i < done
            ? 'w-2 bg-white'
            : i === done
              ? 'w-6 bg-gradient-to-r from-[var(--lv-glow)] to-[var(--lv-glow-2)] shadow-[0_0_10px_var(--lv-glow)]'
              : 'w-2 bg-white/20',
        )}
      />
    ))}
  </div>
);
