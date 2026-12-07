import type { IAiJob, ITrainingPlan } from '@lib/api';

import { DisabledAiControl } from '@components/ai/DisabledAiControl';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@components/ui/dialog';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { AiChatError, aiErrorText, streamCreatePlan } from '@lib/ai';
import { loadAiJob, loadAiJobs, refreshPlans } from '@lib/api';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const waitForPlanId = async (
  personId: string,
  jobId?: string,
): Promise<string> => {
  const started = Date.now();
  while (Date.now() - started < 270_000) {
    const job: IAiJob | undefined = jobId
      ? await loadAiJob(personId, jobId).catch(() => undefined)
      : (await loadAiJobs(personId, { kind: 'create-plan' }))[0];
    if (job?.status === 'done' && job.planId) {
      return job.planId;
    }
    if (job?.status === 'error') {
      throw new Error(job.error || 'Plan generation failed');
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Timed out waiting for the plan');
};

/** One tap: generate a plan from recent workouts, save it, open it. */
export const CreatePlanWithAi = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { preferences } = useSettings();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openPlan = async (planId: string) => {
    await refreshPlans(activePersonId);
    toast.success(t('training.plans.createdWithAi'));
    setOpen(false);
    navigate(`/plans/${planId}`);
  };

  const run = async () => {
    if (!AI_ENABLED) {
      return;
    }
    setOpen(true);
    setBusy(true);
    setError(null);
    let plan: ITrainingPlan | undefined;
    let jobId: string | undefined;
    try {
      await streamCreatePlan(
        activePersonId,
        { provider: preferences.aiProvider, lang: i18n.language },
        {
          onMeta: (meta) => {
            jobId = meta.jobId;
          },
          onChunk: () => undefined,
          onEvent: (event) => {
            if (event.plan && typeof event.plan === 'object') {
              plan = event.plan as ITrainingPlan;
            }
          },
        },
      );
      if (!plan?.id) {
        const id = await waitForPlanId(activePersonId, jobId);
        await openPlan(id);

        return;
      }
      await openPlan(plan.id);
    } catch (err) {
      try {
        const id = await waitForPlanId(activePersonId, jobId);
        await openPlan(id);

        return;
      } catch (waitErr) {
        const message =
          err instanceof AiChatError && err.code
            ? aiErrorText(err, t, '')
            : err instanceof Error
              ? err.message
              : waitErr instanceof Error
                ? waitErr.message
                : t('training.plans.createWithAiError');
        setError(message || t('training.plans.createWithAiError'));
      }
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (busy) {
      return;
    }
    setOpen(false);
    setError(null);
  };

  return (
    <>
      {AI_ENABLED ? (
        <Button onClick={() => void run()} variant={'outline'}>
          <Sparkles className={'mr-2 h-4 w-4'} />
          {t('training.plans.createWithAi')}
        </Button>
      ) : (
        <DisabledAiControl>
          <Button disabled variant={'outline'}>
            <Sparkles className={'mr-2 h-4 w-4'} />
            {t('training.plans.createWithAi')}
          </Button>
        </DisabledAiControl>
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            close();
          }
        }}
      >
        <DialogContent
          className={'rounded-3xl px-6 py-8 sm:max-w-md'}
          showCloseButton={false}
        >
          <DialogTitle className={'sr-only'}>
            {t('training.plans.creatingWithAi')}
          </DialogTitle>
          <DialogDescription className={'sr-only'}>
            {t('training.plans.creatingWithAiHint')}
          </DialogDescription>
          {error ? (
            <div className={'space-y-4 text-center'}>
              <p className={'text-sm text-destructive'}>{error}</p>
              <div className={'flex justify-center gap-2'}>
                <Button onClick={() => void run()}>
                  {t('training.plans.createWithAiRetry')}
                </Button>
                <Button onClick={close} variant={'outline'}>
                  {t('training.plans.createWithAiCancel')}
                </Button>
              </div>
            </div>
          ) : (
            <div className={'flex flex-col items-center gap-4 text-center'}>
              <div className={'relative h-16 w-16'}>
                <span
                  className={
                    'absolute inset-0 animate-ping rounded-full bg-primary/15'
                  }
                />
                <span
                  className={
                    'absolute inset-2 flex items-center justify-center rounded-full bg-primary/10'
                  }
                >
                  <Sparkles className={'h-6 w-6 text-primary'} />
                </span>
              </div>
              <div className={'space-y-1'}>
                <p className={'text-lg font-semibold tracking-tight'}>
                  {t('training.plans.creatingWithAi')}
                </p>
                <p className={'text-sm text-muted-foreground'}>
                  {t('training.plans.creatingWithAiHint')}
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
