import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { EM_DASH } from '@constants/display';
import { useActivePerson } from '@contexts/useActivePerson';
import { useGoalHistory } from '@hooks/useGoalHistory';
import { deleteGoalHistory } from '@lib/api';
import { X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const MAX_ROWS = 6;

/** Recent goal versions (date + values); adherence uses the one in force each day. */
export const GoalHistory = () => {
  const { t, i18n } = useTranslation();
  const history = useGoalHistory();
  const { activePersonId } = useActivePerson();
  const [busy, setBusy] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  if (history.length === 0) {
    return null;
  }
  const remove = (validFrom: string) => {
    setBusy(true);
    deleteGoalHistory(activePersonId, validFrom)
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  const clearHistory = async () => {
    setBusy(true);
    try {
      await deleteGoalHistory(activePersonId, null);
    } catch {
      // Keep the previous behaviour: a failed clear is swallowed here.
    } finally {
      setBusy(false);
      setConfirmClearOpen(false);
    }
  };
  const show = (v: number | null) => (v === null ? EM_DASH : String(v));

  return (
    <div className={'mt-4 space-y-1 border-t pt-3'}>
      <div className={'flex items-center justify-between gap-2'}>
        <p className={'text-sm font-medium'}>{t('calculator.goal.history')}</p>
        <button
          disabled={busy}
          onClick={() => setConfirmClearOpen(true)}
          type={'button'}
          className={
            'text-xs text-muted-foreground hover:text-destructive disabled:opacity-50'
          }
        >
          {t('calculator.goal.clearHistory')}
        </button>
      </div>

      <ul className={'space-y-0.5 text-xs text-muted-foreground tabular-nums'}>
        {history.slice(0, MAX_ROWS).map((v) => (
          <li className={'flex items-center gap-1'} key={v.validFrom}>
            <span className={'min-w-0 flex-1'}>
              {new Date(`${v.validFrom}T12:00:00`).toLocaleDateString(
                i18n.language,
              )}
              {': '}
              {v.kcal === null &&
              v.protein === null &&
              v.fat === null &&
              v.carbs === null
                ? t('calculator.goal.removed')
                : t('calculator.goal.version', {
                    kcal: show(v.kcal),
                    protein: show(v.protein),
                    fat: show(v.fat),
                    carbs: show(v.carbs),
                  })}
            </span>
            <button
              aria-label={t('calculator.goal.deleteVersion')}
              disabled={busy}
              onClick={() => remove(v.validFrom)}
              type={'button'}
              className={
                'rounded p-0.5 hover:text-destructive disabled:opacity-50'
              }
            >
              <X className={'h-3 w-3'} />
            </button>
          </li>
        ))}
      </ul>

      <ConfirmDeleteDialog
        confirmLabel={t('calculator.goal.clearHistory')}
        description={t('calculator.goal.clearHistoryConfirm')}
        onConfirm={clearHistory}
        onOpenChange={setConfirmClearOpen}
        open={confirmClearOpen}
        title={t('calculator.goal.history')}
      />
    </div>
  );
};
