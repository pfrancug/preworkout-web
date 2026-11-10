import type { OptionSelectProps } from './types';

import { Label } from '@components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { NONE_VALUE } from '@constants/training';

/** Labelled select over string options, optionally with a "none" entry. */
export const OptionSelect = ({
  label,
  value,
  options,
  noneLabel,
  onChange,
}: OptionSelectProps) => (
  <div className={'space-y-2'}>
    <Label>{label}</Label>
    <Select
      onValueChange={(v) => onChange(v === NONE_VALUE ? null : v)}
      value={value ?? NONE_VALUE}
    >
      <SelectTrigger aria-label={label} className={'w-full'}>
        <SelectValue />
      </SelectTrigger>

      <SelectContent className={'max-h-72'}>
        {noneLabel !== undefined && (
          <SelectItem value={NONE_VALUE}>{noneLabel}</SelectItem>
        )}

        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);
