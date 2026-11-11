import { Loader2 } from 'lucide-react';

/** Compact “still running in the background” line, iOS-first. */
export const BackgroundBanner = ({ message }: { message: string }) => (
  <div
    role={'status'}
    className={
      'flex items-center gap-2 rounded-2xl border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground'
    }
  >
    <Loader2 className={'h-4 w-4 shrink-0 animate-spin text-primary'} />
    <span>{message}</span>
  </div>
);
