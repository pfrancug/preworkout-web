import type { VariantSelectProps } from './types';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { NONE_VALUE } from '@constants/training';
import { useTranslation } from 'react-i18next';

/** Progression variant of an exercise (from the library's variants list). */
export const VariantSelect = ({
  exercise,
  value,
  onChange,
}: VariantSelectProps) => {
  const { t } = useTranslation();
  const variants = exercise?.variants ?? [];
  // Keep a stored variant even if the library list changed since
  const options =
    value && !variants.includes(value) ? [...variants, value] : variants;

  if (options.length === 0) {
    return null;
  }

  return (
    <Select
      onValueChange={(v) => onChange(v === NONE_VALUE ? null : v)}
      value={value ?? NONE_VALUE}
    >
      <SelectTrigger
        aria-label={t('training.fields.variant')}
        className={'h-8 w-full text-xs sm:w-64'}
      >
        <SelectValue />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value={NONE_VALUE}>
          {`${t('training.fields.variant')}: ${t('training.fields.none')}`}
        </SelectItem>

        {options.map((variant, i) => (
          <SelectItem key={variant} value={variant}>
            {`${i + 1}. ${variant}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
