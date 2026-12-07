import { AiDisabledBanner } from '@components/ai/AiDisabledBanner';
import { ModelList } from '@components/ai/system/ModelList';
import { PipelineSteps } from '@components/ai/system/PipelineSteps';
import { ResourcesPanel } from '@components/ai/system/ResourcesPanel';
import { StateChip } from '@components/ai/system/StateChip';
import { TaskTable } from '@components/ai/system/TaskTable';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { Alert, AlertDescription } from '@components/ui/alert';
import { Button } from '@components/ui/button';
import { Skeleton } from '@components/ui/skeleton';
import { AI_ENABLED } from '@constants/features';
import { useSystemStatus } from '@hooks/useSystemStatus';
import { warmupLocalModel } from '@lib/api';
import { Loader2, Zap } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

/** AI models, their pipeline and which model is used for which task. */
export const SystemPage = () => {
  const { t } = useTranslation();
  const { status, error, refresh } = useSystemStatus();
  const [warming, setWarming] = useState(false);

  const warmup = async () => {
    if (!AI_ENABLED) {
      return;
    }
    setWarming(true);
    try {
      const r = await warmupLocalModel();
      toast.success(
        r.loadedNow
          ? t('system.warmup.loaded', {
              model: r.model,
              seconds: (r.ms / 1000).toFixed(1),
            })
          : t('system.warmup.already', { model: r.model }),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setWarming(false);
      void refresh();
    }
  };

  const healthy = status?.pipeline.every((s) => s.status !== 'error') ?? false;

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <PageHeader
        description={t('system.description')}
        title={t('system.title')}
        actions={
          <>
            {status && (
              <StateChip
                label={healthy ? t('system.live') : t('system.problem')}
                tone={healthy ? 'ok' : 'error'}
              />
            )}

            {status?.provider === 'local' && status.status.local.available && (
              <Button
                disabled={warming}
                onClick={() => void warmup()}
                variant={'outline'}
              >
                {warming ? <Loader2 className={'animate-spin'} /> : <Zap />}
                {t('system.warmup.button')}
              </Button>
            )}
          </>
        }
      />

      {!AI_ENABLED && <AiDisabledBanner />}

      {AI_ENABLED && error && (
        <Alert variant={'destructive'}>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {AI_ENABLED && !status && !error && (
        <Skeleton className={'h-96 w-full'} />
      )}

      {AI_ENABLED && status && (
        <div
          className={'grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6'}
        >
          <div className={'min-w-0 space-y-4 lg:space-y-6'}>
            <PipelineSteps status={status} />
            <ModelList status={status} />
            <TaskTable status={status} />
          </div>

          <aside className={'min-w-0'}>
            <ResourcesPanel status={status} />
          </aside>
        </div>
      )}
    </PageContainer>
  );
};
