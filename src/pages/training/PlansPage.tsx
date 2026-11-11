import type { ITrainingPlanSummary } from '@lib/api';

import { BackgroundBanner } from '@components/ai/BackgroundBanner';
import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { CreatePlanWithAi } from '@components/training/CreatePlanWithAi';
import { PageHeader } from '@components/training/PageHeader';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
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
  const { plans, loading } = usePlans();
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
    <div
      className={
        'mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'
      }
    >
      <PageHeader
        description={t('training.plans.description')}
        icon={<ClipboardList className={'h-8 w-8 text-primary'} />}
        title={t('training.plans.title')}
        actions={
          <>
            <CreatePlanWithAi />
            <Button onClick={() => navigate('/plans/new')}>
              <Plus className={'mr-2 h-4 w-4'} />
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

      {!loading && plans.length === 0 && !generating && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.plans.empty')}
        </p>
      )}

      <div className={'space-y-2'}>
        {plans.map((plan) => (
          <Card
            className={'cursor-pointer py-3 transition-colors hover:bg-accent'}
            key={plan.id}
            onClick={() => navigate(`/plans/${plan.id}`)}
          >
            <CardContent className={'flex flex-wrap items-center gap-3 px-4'}>
              <div className={'flex min-w-0 flex-1 flex-col gap-1'}>
                <div className={'flex flex-wrap items-center gap-2'}>
                  <span className={'font-medium'}>{plan.name}</span>

                  {plan.isActive && <Badge>{t('training.plans.active')}</Badge>}

                  <Badge variant={'outline'}>
                    {t('training.plans.daysCount', { count: plan.dayCount })}
                  </Badge>
                </div>

                {(plan.goal || plan.startDate) && (
                  <span className={'truncate text-xs text-muted-foreground'}>
                    {[
                      plan.goal,
                      plan.startDate &&
                        `${plan.startDate}${plan.endDate ? ` ${EN_DASH} ${plan.endDate}` : ''}`,
                    ]
                      .filter(Boolean)
                      .join(' | ')}
                  </span>
                )}
              </div>

              <div
                className={'flex gap-1'}
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  onClick={() => toggleActive(plan)}
                  size={'sm'}
                  variant={plan.isActive ? 'secondary' : 'outline'}
                >
                  <Power className={'mr-1 h-4 w-4'} />
                  {plan.isActive
                    ? t('training.plans.deactivate')
                    : t('training.plans.activate')}
                </Button>

                <Button
                  aria-label={t('common.delete')}
                  className={'text-destructive'}
                  onClick={() => setToDelete(plan)}
                  size={'icon'}
                  variant={'ghost'}
                >
                  <Trash2 className={'h-4 w-4'} />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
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
    </div>
  );
};
