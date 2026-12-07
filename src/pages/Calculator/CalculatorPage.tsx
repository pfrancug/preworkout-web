import type { ICalculatorForm } from './types';

import { NutritionGoalCard } from '@components/goals/NutritionGoalCard';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { CALCULATOR_DEFAULTS } from '@constants/storage';
import { useDataSet } from '@contexts/useDataSet';
import { useSettings } from '@contexts/useSettings';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CalculatorForm } from './components/CalculatorForm';
import { Equation } from './components/Equation';
import { Results } from './components/Results';
import { calculate } from './utils/calculate';

export const CalculatorPage = () => {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const { dataSet } = useDataSet();

  const lastWeight = useMemo(() => {
    if (!dataSet || dataSet.length === 0) {
      return null;
    }

    const sorted = [...dataSet].sort(
      (a, b) => b.date.getTime() - a.date.getTime(),
    );
    const rowWithWeight = sorted.find(
      (row) => row.weight !== null && row.weight > 0,
    );

    return rowWithWeight?.weight ?? null;
  }, [dataSet]);

  const initialValues = useMemo<ICalculatorForm>(() => {
    const profileWeight = Number(settings.weight);

    return {
      gender:
        settings.sex === 'male' || settings.sex === 'female'
          ? settings.sex
          : 'male',
      age: settings.age ? Number(settings.age) : CALCULATOR_DEFAULTS.AGE,
      height: settings.height
        ? Number(settings.height)
        : CALCULATOR_DEFAULTS.HEIGHT,
      // The server profile weight wins; the diary's last weight is the fallback.
      weight:
        profileWeight > 0 && Number.isFinite(profileWeight)
          ? profileWeight
          : (lastWeight ?? CALCULATOR_DEFAULTS.WEIGHT),
      activity:
        settings.activity && settings.activity > 0
          ? settings.activity
          : CALCULATOR_DEFAULTS.ACTIVITY,
    };
  }, [
    settings.sex,
    settings.age,
    settings.height,
    settings.weight,
    settings.activity,
    lastWeight,
  ]);

  const [formValues, setFormValues] = useState<ICalculatorForm>(initialValues);

  const result = useMemo(() => calculate(formValues), [formValues]);

  const handleChange = <K extends keyof ICalculatorForm>(
    field: K,
    value: ICalculatorForm[K],
  ) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'}>
      <PageHeader
        description={t('calculator.description')}
        title={t('calculator.title')}
      />

      <CalculatorForm onChange={handleChange} values={formValues} />

      <Results result={result} />

      <NutritionGoalCard
        weightKg={formValues.weight}
        presets={[
          { label: t('calculator.results.maintain'), kcal: result.maintain },
          { label: t('calculator.results.midLoss'), kcal: result.mid },
          { label: t('calculator.results.loss'), kcal: result.loss },
        ]}
      />

      <Equation />
    </PageContainer>
  );
};
