/** "4:07", "1:05:03"; negative (over time) as "+0:12". */
export const formatClock = (seconds: number): string => {
  const over = seconds < 0;
  const total = Math.floor(
    Math.abs(over ? Math.floor(seconds) : Math.ceil(seconds)),
  );
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const body =
    h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;

  return over ? `+${body}` : body;
};

/** Elapsed time (never negative, rounded down). */
export const formatElapsed = (ms: number): string =>
  formatClock(Math.floor(Math.max(0, ms) / 1000));
