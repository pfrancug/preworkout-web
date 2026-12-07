export const LoadingDots = () => (
  <div className={'flex items-center gap-1 py-1'}>
    <span
      className={
        'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40 [animation-delay:-0.3s]'
      }
    />

    <span
      className={
        'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40 [animation-delay:-0.15s]'
      }
    />

    <span
      className={'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40'}
    />
  </div>
);
