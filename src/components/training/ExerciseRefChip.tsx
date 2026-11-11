import type { ExerciseRefChipProps } from './types';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';

import { Popover, PopoverAnchor, PopoverContent } from '@components/ui/popover';
import { cn } from '@lib/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ExerciseSummary } from './ExerciseSummary';

const OPEN_DELAY = 200;
const CLOSE_DELAY = 150;

/**
 * The one exercise name chip used everywhere (workouts, plans, quick log,
 * reports, chat, library). Hover (mouse), focus or tap opens a card with the
 * exercise details; the card body mounts only while open. Escape, a tap
 * outside or a second tap closes it; Enter / Space opens it and moves focus
 * into the card (its links).
 */
export const ExerciseRefChip = ({
  exercise,
  byId,
  className,
}: ExerciseRefChipProps) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** How it was opened: hover keeps focus on the page, keys move it in. */
  const via = useRef<'hover' | 'focus' | 'tap' | 'key'>('hover');

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const later = (fn: () => void, ms: number) => {
    clear();
    timer.current = setTimeout(fn, ms);
  };

  useEffect(() => clear, [clear]);

  const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') {
      return;
    }
    via.current = 'hover';
    later(() => setOpen(true), OPEN_DELAY);
  };
  const onPointerLeave = (e: PointerEvent) => {
    // Pinned (tap / keyboard) cards stay until Escape or a tap outside
    if (
      e.pointerType !== 'mouse' ||
      via.current === 'tap' ||
      via.current === 'key'
    ) {
      return;
    }
    later(() => setOpen(false), CLOSE_DELAY);
  };

  const onClick = (e: MouseEvent) => {
    // Chips sit inside clickable cards / rows: never trigger those
    e.stopPropagation();
    e.preventDefault();
    clear();
    if (open && via.current === 'hover') {
      // A click after hovering pins the card instead of closing it
      via.current = 'tap';

      return;
    }
    via.current = 'tap';
    setOpen((o) => !o);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      via.current = 'key';
      clear();
      setOpen(true);
      // Already open (from focus): move focus into the card now
      requestAnimationFrame(() =>
        contentRef.current
          ?.querySelector<HTMLElement>('a, button, [tabindex="0"]')
          ?.focus(),
      );
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const onFocus = () => {
    if (triggerRef.current?.matches(':focus-visible')) {
      via.current = 'focus';
      later(() => setOpen(true), OPEN_DELAY);
    }
  };
  const onBlur = () => {
    later(() => {
      if (!contentRef.current?.contains(document.activeElement)) {
        setOpen(false);
      }
    }, CLOSE_DELAY);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverAnchor asChild>
        <span
          aria-expanded={open}
          aria-haspopup={'dialog'}
          aria-label={t('training.exerciseCard.open', { name: exercise.name })}
          onBlur={onBlur}
          onClick={onClick}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          ref={triggerRef}
          role={'button'}
          tabIndex={0}
          className={cn(
            'not-prose inline-flex cursor-help items-center rounded-sm bg-primary/10 px-1 font-semibold text-primary outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring/50',
            className,
          )}
        >
          {exercise.name}
        </span>
      </PopoverAnchor>

      {open && (
        <PopoverContent
          align={'start'}
          aria-label={exercise.name}
          className={'w-80 max-w-[calc(100vw-1rem)] p-3'}
          collisionPadding={8}
          onBlur={onBlur}
          onClick={stop}
          onFocus={clear}
          onKeyDown={stop}
          onPointerEnter={(e) => e.pointerType === 'mouse' && clear()}
          onPointerLeave={onPointerLeave}
          ref={contentRef}
          role={'dialog'}
          side={'top'}
          onCloseAutoFocus={(e) => {
            // Back to the chip only when the keyboard took focus into the card
            e.preventDefault();
            if (via.current === 'key') {
              triggerRef.current?.focus({ preventScroll: true });
            }
          }}
          onInteractOutside={(e) => {
            // The chip itself toggles; do not close-then-reopen
            if (triggerRef.current?.contains(e.target as Node)) {
              e.preventDefault();
            }
          }}
          onOpenAutoFocus={(e) => {
            if (via.current !== 'key') {
              e.preventDefault();
            }
          }}
        >
          <ExerciseSummary byId={byId} exercise={exercise} />
        </PopoverContent>
      )}
    </Popover>
  );
};
