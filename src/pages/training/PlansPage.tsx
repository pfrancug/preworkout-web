import type { ITrainingPlanSummary } from '@lib/api';

import { BackgroundBanner } from '@components/ai/BackgroundBanner';
import { PageContainer } from '@components/PageContainer';
import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { CreatePlanWithAi } from '@components/training/CreatePlanWithAi';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { EN_DASH } from '@constants/display';
import { useActivePerson } from '@contexts/useActivePerson';
import { useAiJobs } from '@hooks/useAiJobs';
import { usePlans } from '@hooks/usePlans';
import { refreshPlans } from '@lib/api';
import { deletePlan, setPlanActive } from '@lib/api';
import { ClipboardList, Plus, Power, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

/** Training plans of the active person; one can be active. */
export const PlansPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { plans, loading, error, retry } = usePlans();
  const { active: planJobs, jobs: recentPlanJobs } = useAiJobs('create-plan');
  const [toDelete, setToDelete] = useState<ITrainingPlanSummary | null>(null);
  const generating = planJobs.length > 0;

  useEffect(() => {
    if (recentPlanJobs.some((job) => job.status === 'done' && job.planId)) {
      void refreshPlans(activePersonId);
    }
  }, [recentPlanJobs, activePersonId]);

  const toggleActive = async (plan: ITrainingPlanSummary) => {
    try {
      await setPlanActive(activePersonId, plan.id, !plan.isActive);
      toast.success(
        plan.isActive
          ? t('training.plans.deactivated')
          : t('training.plans.activated'),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDelete = async () => {
    if (!toDelete) {
      return;
    }
    await deletePlan(activePersonId, toDelete.id);
    toast.success(t('training.plans.deleted'));
    setToDelete(null);
  };

  return (
    <PageContainer className={'gap-3 p-3 sm:gap-6 sm:p-6'}>
      <PageHeader
        description={t('training.plans.description')}
        icon={<ClipboardList className={'h-8 w-8 text-primary'} />}
        title={t('training.plans.title')}
        actions={
          <>
            <CreatePlanWithAi />
            <Button
              className={'h-9'}
              onClick={() => navigate('/plans/new')}
              size={'sm'}
              variant={'outline'}
            >
              <Plus className={'mr-1 h-4 w-4'} />
              {t('training.plans.add')}
            </Button>
          </>
        }
      />

      {generating && (
        <BackgroundBanner
          message={t('training.plans.generatingInBackground')}
        />
      )}

      {error && (
        <div className={'flex items-center gap-3'}>
          <p className={'text-sm text-destructive'}>{t('common.loadError')}</p>
          <Button onClick={() => void retry()} size={'sm'} variant={'outline'}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {!loading && !error && plans.length === 0 && !generating && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.plans.empty')}
        </p>
      )}

      <div
        className={
          'divide-y divide-border/60 overflow-hidden rounded-xl border border-border/50'
        }
      >
        {plans.map((plan) => {
          const meta = [
            t('training.plans.daysCount', { count: plan.dayCount }),
            plan.goal,
            plan.startDate &&
              `${plan.startDate}${plan.endDate ? ` ${EN_DASH} ${plan.endDate}` : ''}`,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <div
              key={plan.id}
              className={
                'flex items-center gap-2 px-3 py-2.5 hover:bg-accent/60'
              }
            >
              <button
                className={'min-w-0 flex-1 text-left'}
                onClick={() => navigate(`/plans/${plan.id}`)}
                type={'button'}
              >
                <span className={'flex min-w-0 items-center gap-1.5'}>
                  {plan.isActive && (
                    <span
                      className={'size-1.5 shrink-0 rounded-full bg-primary'}
                      title={t('training.plans.active')}
                    />
                  )}
                  <span className={'truncate text-[15px] font-medium'}>
                    {plan.name}
                  </span>
                </span>
                {meta && (
                  <span
                    className={
                      'mt-0.5 block truncate text-xs text-muted-foreground'
                    }
                  >
                    {meta}
                  </span>
                )}
              </button>
              <Button
                className={'h-8 w-8 shrink-0'}
                onClick={() => void toggleActive(plan)}
                size={'icon'}
                variant={'ghost'}
                aria-label={
                  plan.isActive
                    ? t('training.plans.deactivate')
                    : t('training.plans.activate')
                }
              >
                <Power className={'h-4 w-4'} />
              </Button>
              <Button
                aria-label={t('common.delete')}
                className={'h-8 w-8 shrink-0 text-destructive'}
                onClick={() => setToDelete(plan)}
                size={'icon'}
                variant={'ghost'}
              >
                <Trash2 className={'h-4 w-4'} />
              </Button>
            </div>
          );
        })}
      </div>

      <ConfirmDeleteDialog
        onConfirm={handleDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        open={!!toDelete}
        title={t('training.plans.deleteTitle')}
        description={t('training.plans.deleteConfirm', {
          name: toDelete?.name ?? '',
        })}
      />
    </PageContainer>
  );
};
