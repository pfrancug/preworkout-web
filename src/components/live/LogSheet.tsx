import type { SetField } from './fields';
import type { ExerciseMeasurement, IExercise, IWorkoutSet } from '@lib/api';

import { cn } from '@lib/utils';
import { Check, ChevronDown, Flame, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { applyStepsToSet, isComboSequence } from '../../../shared/workoutSets';
import { ComboStepList } from './ComboSteps';
import { FIELD_SPECS, primaryField, rpeHintKey, withField } from './fields';
import { NumberDial } from './NumberDial';
import { LvCta, LvPill, LvSheet } from './ui';

export interface LogSheetState {
  /** Changes on every opening so the draft starts fresh. */
  key: string;
  mode: 'log' | 'edit';
  title: string;
  subtitle: string;
  measurement: ExerciseMeasurement;
  set: IWorkoutSet;
  sequence?: string[];
}

interface LogSheetProps {
  state: LogSheetState | null;
  open: boolean;
  byId?: Map<string, IExercise>;
  onClose: () => void;
  onConfirm: (set: IWorkoutSet) => void;
  onDelete: () => void;
  onStep: () => void;
}

const Body = ({
  state,
  byId,
  onConfirm,
  onDelete,
  onStep,
}: Omit<LogSheetProps, 'open' | 'onClose' | 'state'> & {
  state: LogSheetState;
}) => {
  const { t } = useTranslation();
  const sequence = state.sequence ?? [];
  const combo = isComboSequence(sequence) && !!byId;
  const primary = primaryField(state.measurement, state.set);
  const [draft, setDraft] = useState(state.set);
  const [field, setField] = useState<SetField>(primary);
  const hasExtras =
    draft.rpe !== null ||
    draft.rir !== null ||
    draft.notes !== '' ||
    draft.isWarmup ||
    (state.measurement !== 'reps_weight' && draft.weightKg !== null);
  const [more, setMore] = useState(hasExtras);
  const [noteOpen, setNoteOpen] = useState(draft.notes !== '');

  const unit = (f: SetField, v: number | null) => {
    switch (f) {
      case 'reps':
        return t('training.live.u.reps');
      case 'holdSeconds':
        return (v ?? 0) < 60
          ? t('training.live.u.seconds')
          : t('training.live.u.time');
      case 'durationSeconds':
        return t('training.live.u.time');
      case 'weightKg':
        return t('training.live.u.load');
      case 'distanceM':
        return t('training.live.u.meters');
      case 'rpe':
        return 'RPE';
      case 'rir':
        return t('training.live.u.rir');
    }
  };

  const chipText = (f: SetField): string => {
    const v = draft[f];
    const spec = FIELD_SPECS[f];
    if (v === null) {
      return t(`training.live.chip.${f}`);
    }
    switch (f) {
      case 'weightKg':
        return `+${spec.format(v)} kg`;
      case 'rpe':
        return `RPE ${spec.format(v)}`;
      case 'rir':
        return `RIR ${v}`;
      case 'distanceM':
        return `${v} m`;
      case 'reps':
        return `${v} ${t('training.live.u.repsShort')}`;
      default:
        return `${spec.format(v)}${v < 60 && f === 'holdSeconds' ? ' s' : ''}`;
    }
  };

  const always: SetField[] = [primary];
  if (state.measurement === 'reps_weight') {
    always.push('weightKg');
  }
  if (state.measurement === 'distance_time') {
    always.push('distanceM');
  }
  const extras = (['weightKg', 'rpe', 'rir'] as SetField[]).filter(
    (f) => !always.includes(f),
  );
  const hint =
    field === 'rpe' && rpeHintKey(draft.rpe)
      ? t(`training.live.rpeHint.${rpeHintKey(draft.rpe)}`)
      : undefined;

  const chip = (f: SetField) => (
    <LvPill
      className={'h-10 px-3.5 text-[14px]'}
      key={f}
      on={field === f}
      onClick={() => setField(f)}
    >
      {chipText(f)}
    </LvPill>
  );

  return (
    <div className={'flex min-h-0 flex-col px-5'}>
      <div className={'mb-5 text-center'}>
        <p className={'lv-caps'}>{state.subtitle}</p>
        <p className={'mt-1 truncate text-[19px] font-semibold tracking-tight'}>
          {state.title}
        </p>
      </div>

      {combo && (
        <ComboStepList
          byId={byId}
          className={'mx-auto mb-4'}
          steps={draft.steps}
          onChange={(steps) =>
            setDraft((d) => applyStepsToSet({ ...d, steps }, sequence))
          }
        />
      )}

      {!combo && (
        <NumberDial
          caption={hint}
          key={field}
          onChange={(v) => setDraft((d) => withField(d, field, v))}
          onStep={onStep}
          spec={FIELD_SPECS[field]}
          unit={unit(field, draft[field])}
          value={draft[field]}
          labels={{
            less: t('training.live.less'),
            more: t('training.live.more'),
          }}
        />
      )}

      <div className={'mt-5 flex flex-wrap justify-center gap-2'}>
        {always.length > 1 && always.map(chip)}
        {more && extras.map(chip)}
        {more && (
          <>
            <LvPill
              className={'h-10 px-3.5 text-[14px]'}
              on={noteOpen}
              onClick={() => setNoteOpen((o) => !o)}
            >
              {t('training.live.chip.note')}
            </LvPill>
            <LvPill
              className={'h-10 px-3.5 text-[14px]'}
              on={draft.isWarmup}
              onClick={() => setDraft((d) => ({ ...d, isWarmup: !d.isWarmup }))}
            >
              <Flame className={'size-4'} />
              {t('training.live.chip.warmup')}
            </LvPill>
          </>
        )}
        {!more && (
          <LvPill
            className={'h-10 px-3.5 text-[14px] text-[var(--lv-muted)]'}
            onClick={() => setMore(true)}
          >
            {t('training.live.moreOptions')}
            <ChevronDown className={'size-4'} />
          </LvPill>
        )}
      </div>

      {noteOpen && more && (
        <textarea
          maxLength={500}
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
          placeholder={t('training.live.setNotePlaceholder')}
          value={draft.notes}
          className={
            'lv-glass lv-screen-in mt-3 min-h-20 w-full resize-none rounded-2xl px-4 py-3 text-[15px] text-white outline-none placeholder:text-white/35'
          }
        />
      )}

      <LvCta
        className={'mt-6'}
        onClick={() =>
          onConfirm(combo ? applyStepsToSet(draft, sequence) : draft)
        }
      >
        <Check className={'size-5'} strokeWidth={3} />
        {state.mode === 'log'
          ? t('training.live.confirmSet')
          : t('training.live.saveChanges')}
      </LvCta>
      {state.mode === 'edit' && (
        <button
          onClick={onDelete}
          type={'button'}
          className={cn(
            'lv-press mt-2 flex h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-[var(--lv-danger)]',
          )}
        >
          <Trash2 className={'size-4'} />
          {t('training.live.deleteSet')}
        </button>
      )}
    </div>
  );
};

/** "Log set" drawer: the planned value is prefilled, one tap confirms it. */
export const LogSheet = ({ state, open, onClose, ...rest }: LogSheetProps) => {
  const { t } = useTranslation();

  return (
    <LvSheet label={t('training.live.logSheet')} onClose={onClose} open={open}>
      {state && <Body key={state.key} state={state} {...rest} />}
    </LvSheet>
  );
};
