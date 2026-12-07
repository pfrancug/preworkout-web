import type { MenuSheetProps } from './types';
import type { ReactNode } from 'react';

import { MIDDLE_DOT } from '@constants/display';
import { cn } from '@lib/utils';
import {
  Flag,
  ListOrdered,
  Pause,
  Play,
  Plus,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatElapsed } from './format';
import { LvSheet, LvSwitch } from './ui';

const Row = ({
  icon,
  label,
  onClick,
  right,
  tone,
}: {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  right?: ReactNode;
  tone?: 'danger' | 'good';
}) => (
  <div
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    className={cn(
      'flex min-h-14 w-full items-center gap-3 px-4 text-left text-[17px]',
      onClick && 'lv-press cursor-pointer active:bg-white/5',
      tone === 'danger' && 'text-[var(--lv-danger)]',
      tone === 'good' && 'text-[var(--lv-lime)]',
    )}
    onKeyDown={(e) =>
      onClick && (e.key === 'Enter' || e.key === ' ') && onClick()
    }
  >
    <span className={'grid size-8 place-items-center rounded-[9px] bg-white/8'}>
      {icon}
    </span>
    <span className={'min-w-0 flex-1'}>{label}</span>
    {right}
  </div>
);

const Group = ({ children }: { children: ReactNode }) => (
  <div
    className={
      'divide-y divide-white/6 overflow-hidden rounded-[20px] bg-white/[0.06]'
    }
  >
    {children}
  </div>
);

/** iOS-style action sheet: pause, add, list, feedback toggles, finish, discard. */
export const MenuSheet = (p: MenuSheetProps) => {
  const { t } = useTranslation();

  return (
    <LvSheet label={t('training.live.menu')} onClose={p.onClose} open={p.open}>
      <div className={'space-y-3 px-4'}>
        <p className={'lv-caps text-center'}>
          {`${t('training.live.title')} ${MIDDLE_DOT} ${formatElapsed(p.elapsedMs)}`}
        </p>
        <Group>
          <Row
            onClick={p.onPause}
            icon={
              p.paused ? (
                <Play className={'size-4'} />
              ) : (
                <Pause className={'size-4'} />
              )
            }
            label={
              p.paused ? t('training.live.resume') : t('training.live.pause')
            }
          />
          <Row
            icon={<Plus className={'size-4'} />}
            label={t('training.live.addExercise')}
            onClick={p.onAdd}
          />
          <Row
            icon={<ListOrdered className={'size-4'} />}
            label={t('training.live.queueOpen')}
            onClick={p.onList}
          />
        </Group>
        <Group>
          <Row
            icon={<Volume2 className={'size-4'} />}
            label={t('training.live.sound')}
            right={
              <LvSwitch
                checked={p.sound}
                label={t('training.live.sound')}
                onChange={p.onSound}
              />
            }
          />
          {p.vibrate !== null && (
            <Row
              icon={<Smartphone className={'size-4'} />}
              label={t('training.live.vibration')}
              right={
                <LvSwitch
                  checked={p.vibrate}
                  label={t('training.live.vibration')}
                  onChange={p.onVibrate}
                />
              }
            />
          )}
        </Group>
        {p.wakeNote && (
          <p className={'px-2 text-[12px] leading-snug text-[var(--lv-faint)]'}>
            {t('training.live.wakeLockUnavailable')}
          </p>
        )}
        <Group>
          <Row
            icon={<Flag className={'size-4'} />}
            label={t('training.live.finish')}
            onClick={p.onFinish}
            tone={'good'}
          />
          <Row
            icon={<Trash2 className={'size-4'} />}
            label={t('training.live.discard')}
            onClick={p.onDiscard}
            tone={'danger'}
          />
        </Group>
      </div>
    </LvSheet>
  );
};
