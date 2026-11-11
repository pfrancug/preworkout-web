import { EM_DASH } from '@constants/display';
import { useGoalHistory } from '@hooks/useGoalHistory';
import { useTranslation } from 'react-i18next';

const MAX_ROWS = 6;

/** Recent goal versions (date + values); adherence uses the one in force each day. */
export const GoalHistory = () => {
  const { t, i18n } = useTranslation();
  const history = useGoalHistory();
  if (history.length < 2) {
    return null;
  }
  const show = (v: number | null) => (v === null ? EM_DASH : String(v));

  return (
    <div className={'mt-4 space-y-1 border-t pt-3'}>
      <p className={'text-sm font-medium'}>{t('calculator.goal.history')}</p>

      <ul className={'space-y-0.5 text-xs text-muted-foreground tabular-nums'}>
        {history.slice(0, MAX_ROWS).map((v) => (
          <li key={v.validFrom}>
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
          </li>
        ))}
      </ul>
    </div>
  );
};
