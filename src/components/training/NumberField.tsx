import type { NumberFieldProps } from './types';

import { Input } from '@components/ui/input';
import { numberValue, parseNumber } from '@lib/training';
import { cn } from '@lib/utils';
import { useState } from 'react';

/** Small numeric input; keeps the typed text, reports a parsed number or null. */
export const NumberField = ({
  value,
  onChange,
  integer = false,
  placeholder,
  ariaLabel,
  className,
  step,
}: NumberFieldProps) => {
  const [text, setText] = useState(numberValue(value));
  const [lastValue, setLastValue] = useState(value);

  // Sync when the value changes from outside (e.g. prefill)
  if (value !== lastValue) {
    setLastValue(value);
    if (parseNumber(text, integer) !== value) {
      setText(numberValue(value));
    }
  }

  return (
    <Input
      aria-label={ariaLabel}
      className={cn('h-8 px-2 text-sm tabular-nums', className)}
      inputMode={integer ? 'numeric' : 'decimal'}
      min={0}
      placeholder={placeholder}
      step={step ?? (integer ? '1' : 'any')}
      type={'number'}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = parseNumber(e.target.value, integer);
        setLastValue(parsed);
        onChange(parsed);
      }}
    />
  );
};
