import type { IconColorPickerProps } from './types';

import {
  ACTIVITY_COLOR_MAP,
  ACTIVITY_COLORS,
  AVAILABLE_ICONS,
} from '@constants/activities';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

import { ActivityIcon } from './ActivityIcon';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

export const IconColorPicker = ({
  icon,
  color,
  onIconChange,
  onColorChange,
}: IconColorPickerProps) => {
  const { t } = useTranslation();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          aria-label={t('settings.categories.pickColorAndIcon')}
          size={'icon'}
          type={'button'}
          variant={'outline'}
        >
          <ActivityIcon
            className={'h-5 w-5'}
            iconId={icon}
            style={{ color: ACTIVITY_COLOR_MAP[color] }}
          />
        </Button>
      </PopoverTrigger>

      <PopoverContent align={'start'} className={'w-auto p-3'}>
        <p className={'mb-2 text-xs font-medium text-muted-foreground'}>
          {t('settings.categories.pickColor')}
        </p>

        <div className={'mb-3 grid grid-cols-5 gap-2'}>
          {ACTIVITY_COLORS.map(({ id, hex }) => (
            <Button
              aria-label={t('settings.categories.colorOption', { hex })}
              aria-pressed={color === id}
              key={id}
              onClick={() => onColorChange(id)}
              size={'icon'}
              type={'button'}
              variant={'outline'}
              className={cn(
                'rounded-lg',
                color === id ? 'border-primary bg-primary/10' : 'border-border',
              )}
            >
              <span
                className={'h-5 w-5 rounded-sm'}
                style={{ backgroundColor: hex }}
              />
            </Button>
          ))}
        </div>

        <p className={'mb-2 text-xs font-medium text-muted-foreground'}>
          {t('settings.categories.pickIcon')}
        </p>

        <div className={'grid grid-cols-5 gap-2'}>
          {AVAILABLE_ICONS.map(({ id, icon: Icon, labelKey }) => (
            // Intentionally does NOT close the popover — users often pick
            // an icon and then switch the color, so keeping it open avoids
            // having to re-open the picker.
            <Button
              aria-label={t(labelKey)}
              aria-pressed={icon === id}
              key={id}
              size={'icon'}
              title={t(labelKey)}
              type={'button'}
              variant={'outline'}
              className={cn(
                'rounded-lg',
                icon === id ? 'border-primary bg-primary/10' : 'border-border',
              )}
              onClick={() => {
                onIconChange(id);
              }}
            >
              <Icon
                className={'h-5 w-5'}
                style={{ color: ACTIVITY_COLOR_MAP[color] }}
              />
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
