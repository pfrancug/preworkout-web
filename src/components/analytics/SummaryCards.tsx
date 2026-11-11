import type { SummaryCardsProps } from './types';

import { formatNumber, formatSigned } from '@lib/analytics';
import { Activity, Dumbbell, Flame, Scale } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { macrosGoalLine, nutritionGoalLine } from './goalLines';
import { StatCard } from './StatCard';

/** Weight, nutrition, activity and workout stats computed on the server. */
export const SummaryCards = ({ summary }: SummaryCardsProps) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { weight, nutrition, training, range } = summary;
  const n = (v: number | null | undefined, d = 1) => formatNumber(v, lang, d);
  const unit = (v: string | null, u: string) =>
    v === null ? null : `${v} ${u}`;

  return (
    <div className={'grid grid-cols-1 gap-4 sm:grid-cols-2'}>
      <StatCard
        icon={Scale}
        title={t('dashboard.analytics.weight')}
        value={unit(n(weight.avg7 ?? weight.latest?.weight), 'kg')}
        lines={[
          weight.ratePerWeek !== null
            ? t('dashboard.analytics.ratePerWeek', {
                value: formatSigned(weight.ratePerWeek, lang, 2),
              })
            : t('dashboard.analytics.notEnoughWeight'),
          weight.change !== null
            ? t('dashboard.analytics.change', {
                value: formatSigned(weight.change, lang),
                days: range.days,
              })
            : null,
        ]}
      />

      <StatCard
        icon={Flame}
        title={t('dashboard.analytics.nutrition')}
        value={unit(n(nutrition.avg.kcal, 0), 'kcal')}
        lines={[
          nutrition.avg.protein !== null
            ? t('dashboard.analytics.protein', {
                value: n(nutrition.avg.protein, 0),
                perKg: n(nutrition.proteinPerKg, 2) ?? '?',
              })
            : null,
          t('dashboard.analytics.adherence', {
            pct: nutrition.adherencePct,
            logged: nutrition.loggedDays,
            days: range.days,
          }),
          nutritionGoalLine(nutrition, t),
          macrosGoalLine(nutrition, t),
        ]}
      />

      <StatCard
        icon={Activity}
        title={t('dashboard.analytics.activities')}
        lines={[
          training.byCategory
            .slice(0, 3)
            .map((c) => `${c.name} ${c.count}`)
            .join(', ') || null,
          t('dashboard.analytics.gap', {
            days: training.trainingDays,
            gap: training.longestGapDays,
          }),
        ]}
        value={t('dashboard.analytics.perWeek', {
          value: n(training.activitiesPerWeek),
        })}
      />

      <StatCard
        icon={Dumbbell}
        title={t('dashboard.analytics.workouts')}
        value={String(training.workouts)}
        lines={[
          training.workouts > 0
            ? t('dashboard.analytics.workoutMinutes', {
                minutes: training.workoutMinutes,
              })
            : t('dashboard.analytics.noWorkouts'),
          training.avgWorkoutRpe !== null
            ? t('dashboard.analytics.avgRpe', {
                value: n(training.avgWorkoutRpe),
              })
            : null,
        ]}
      />
    </div>
  );
};
