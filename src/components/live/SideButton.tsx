import type { SideButtonProps } from './types';

import { LvIconButton } from './ui';

export const SideButton = ({
  icon,
  label,
  onClick,
  disabled,
}: SideButtonProps) => (
  <div className={'flex w-20 flex-col items-center gap-1.5'}>
    <LvIconButton
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size={58}
    >
      {icon}
    </LvIconButton>
    <span className={'text-[11px] font-medium text-[var(--lv-muted)]'}>
      {label}
    </span>
  </div>
);
