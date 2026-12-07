import type { SheetHeaderProps } from './types';

import { X } from 'lucide-react';

import { LvIconButton } from './ui';

export const SheetHeader = ({
  title,
  sub,
  onClose,
  closeLabel,
}: SheetHeaderProps) => (
  <div className={'flex shrink-0 items-start justify-between gap-3 px-5 pb-3'}>
    <div className={'min-w-0'}>
      <h2 className={'text-[26px] leading-tight font-bold tracking-tight'}>
        {title}
      </h2>
      {sub && (
        <p className={'lv-num mt-0.5 text-[14px] text-[var(--lv-muted)]'}>
          {sub}
        </p>
      )}
    </div>
    <LvIconButton aria-label={closeLabel} onClick={onClose} size={34}>
      <X className={'size-4'} strokeWidth={2.5} />
    </LvIconButton>
  </div>
);
