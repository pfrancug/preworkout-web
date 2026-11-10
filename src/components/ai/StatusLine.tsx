import type { StatusLineProps } from './types';

import { CheckCircle2, XCircle } from 'lucide-react';

export const StatusLine = ({ ok, label, detail }: StatusLineProps) => (
  <div className={'flex items-start gap-2 text-sm'}>
    {ok ? (
      <CheckCircle2 className={'mt-0.5 h-4 w-4 shrink-0 text-green-600'} />
    ) : (
      <XCircle className={'mt-0.5 h-4 w-4 shrink-0 text-destructive'} />
    )}

    <div className={'min-w-0'}>
      <p className={'font-medium'}>{label}</p>
      <p className={'break-words text-muted-foreground'}>{detail}</p>
    </div>
  </div>
);
