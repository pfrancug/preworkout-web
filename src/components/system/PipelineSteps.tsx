import type { PipelineStepRowProps, SystemSectionProps } from './types';
import type { IPipelineStep } from '@lib/api';
import type { TFunction } from 'i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { cn } from '@lib/utils';
import { AlertTriangle, CheckCircle2, Circle, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ModelTags } from './ModelTags';
import { TONE } from './tone';

const ICONS = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  error: XCircle,
  idle: Circle,
};

/** Translated detail line of a step from its machine values. */
const detailOf = (step: IPipelineStep, t: TFunction): string => {
  const v = step.values;
  const key = `system.steps.${step.key}`;
  if (step.key === 'provider') {
    return v.code
      ? t(`chat.errors.${v.code}`, { model: v.model ?? '' })
      : t(`${key}.detail`, {
          provider: t(`chat.provider.${v.provider}`),
          model: v.model,
        });
  }
  if (step.key === 'memory') {
    if (v.provider === 'xai') {
      return t(`${key}.cloud`);
    }
    if (step.status === 'ok') {
      return t(`${key}.loaded`, {
        gpu: v.gpuPct ?? '?',
        vram: v.vramMb ?? '?',
        context: v.context ?? '?',
      });
    }

    return step.status === 'warn'
      ? t(`${key}.willLoad`, { seconds: v.loadTimeoutS })
      : t(`${key}.unavailable`);
  }

  return t(`${key}.detail`, v);
};

const StepRow = ({ step, index }: PipelineStepRowProps) => {
  const { t } = useTranslation();
  const Icon = ICONS[step.status];

  return (
    <div
      className={cn(
        'grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded-md border-l-2 px-2 py-2 md:grid-cols-[20px_minmax(0,1fr)_minmax(0,0.9fr)]',
        step.status === 'error' || step.status === 'warn'
          ? 'border-l-current bg-muted/40'
          : 'border-l-transparent',
        TONE[step.status].text,
      )}
    >
      <Icon className={'mt-0.5 h-4 w-4'} />

      <div className={'min-w-0'}>
        <p className={'truncate text-sm font-medium text-foreground'}>
          {t('system.stepLabel', {
            n: index + 1,
            name: t(`system.steps.${step.key}.title`),
          })}
        </p>

        <p
          className={'truncate text-xs text-muted-foreground'}
          title={detailOf(step, t)}
        >
          {detailOf(step, t)}
        </p>
      </div>

      <div className={'col-start-2 flex items-center md:col-start-3'}>
        <ModelTags models={step.tags} />
      </div>
    </div>
  );
};

/** The AI pipeline from data to the owner's approval, as a list of steps. */
export const PipelineSteps = ({ status }: SystemSectionProps) => {
  const { t } = useTranslation();
  const ok = status.pipeline.filter((s) => s.status === 'ok').length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('system.pipeline')}</CardTitle>

        <p className={'text-sm text-muted-foreground'}>
          {t('system.pipelineSummary', { ok, total: status.pipeline.length })}
        </p>
      </CardHeader>

      <CardContent className={'space-y-0.5'}>
        {status.pipeline.map((step, i) => (
          <StepRow index={i} key={step.key} step={step} />
        ))}
      </CardContent>
    </Card>
  );
};
