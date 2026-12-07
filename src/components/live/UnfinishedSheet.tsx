import type { UnfinishedSheetProps } from './types';

import { useTranslation } from 'react-i18next';

import { LvSheet } from './ui';

/** Blocks finish until leftover exercises are skipped or removed. */
export const UnfinishedSheet = ({
  open,
  onClose,
  names,
  onSkip,
  onRemove,
}: UnfinishedSheetProps) => {
  const { t } = useTranslation();
  const count = names.length;

  return (
    <LvSheet label={t('live.unfinishedTitle')} onClose={onClose} open={open}>
      <div className={'px-5 pt-1 pb-2'}>
        <h2
          className={'text-[22px] leading-tight font-semibold tracking-tight'}
        >
          {t('live.unfinishedTitle')}
        </h2>
        <p className={'mt-1 text-[15px] text-[var(--lv-muted)]'}>
          {t('live.unfinishedCount', { count })}
        </p>
        <ul className={'mt-3 space-y-1.5'}>
          {names.map((name, i) => (
            <li
              className={'truncate text-[15px] text-white/85'}
              key={`${name}-${i}`}
            >
              {name}
            </li>
          ))}
        </ul>
        <div className={'mt-5 space-y-2'}>
          <button
            onClick={onSkip}
            type={'button'}
            className={
              'lv-press h-12 w-full rounded-full bg-white/10 text-[15px] font-semibold'
            }
          >
            {t('live.skipUnfinished')}
          </button>
          <button
            onClick={onRemove}
            type={'button'}
            className={
              'lv-press h-12 w-full rounded-full text-[15px] font-semibold text-[var(--lv-danger)]'
            }
          >
            {t('live.removeUnfinished')}
          </button>
          <button
            onClick={onClose}
            type={'button'}
            className={
              'lv-press h-11 w-full rounded-full text-[15px] font-medium text-[var(--lv-muted)]'
            }
          >
            {t('live.continueWorkout')}
          </button>
        </div>
      </div>
    </LvSheet>
  );
};
