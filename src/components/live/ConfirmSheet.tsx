import type { ConfirmSheetProps } from './types';

import { Trash2 } from 'lucide-react';

import { LvSheet } from './ui';

/** Destructive confirm in the same visual language. */
export const ConfirmSheet = ({
  open,
  onClose,
  title,
  body,
  confirm,
  onConfirm,
  cancel,
}: ConfirmSheetProps) => (
  <LvSheet label={title} onClose={onClose} open={open}>
    <div className={'px-6 pt-2 text-center'}>
      <span
        className={
          'mx-auto grid size-16 place-items-center rounded-full bg-[var(--lv-danger)]/15 text-[var(--lv-danger)]'
        }
      >
        <Trash2 className={'size-7'} />
      </span>
      <h2 className={'mt-4 text-[22px] font-bold tracking-tight'}>{title}</h2>
      <p className={'mt-2 text-[15px] text-[var(--lv-muted)]'}>{body}</p>
      <button
        onClick={onConfirm}
        type={'button'}
        className={
          'lv-press mt-6 h-[56px] w-full rounded-full bg-[var(--lv-danger)] text-[17px] font-semibold text-white'
        }
      >
        {confirm}
      </button>
      <button
        onClick={onClose}
        type={'button'}
        className={
          'lv-press mt-2 h-12 w-full rounded-full text-[17px] font-semibold'
        }
      >
        {cancel}
      </button>
    </div>
  </LvSheet>
);
