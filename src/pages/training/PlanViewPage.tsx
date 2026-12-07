import type { ITrainingPlan } from '@lib/api';

import { DisabledAiControl } from '@components/ai/DisabledAiControl';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { PlanDayView } from '@components/training/view/PlanDayView';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { EN_DASH } from '@constants/display';
import { AI_ENABLED, PLANS_IN_USE } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useDraftExists } from '@hooks/useDraftExists';
import { useExercises } from '@hooks/useExercises';
import { loadPlan } from '@lib/api';
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  Loader2,
  Pencil,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

const PlanView = ({ planId }: { planId: string }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { byId } = useExercises();
  const [plan, setPlan] = useState<ITrainingPlan | null>(null);
  const [notFound, setNotFound] = useState(false);
  const draftPending = useDraftExists(activePersonId, 'plan', planId);

  useEffect(() => {
    let cancelled = false;
    loadPlan(activePersonId, planId)
      .then((p) => !cancelled && setPlan(p))
      .catch(() => !cancelled && setNotFound(true));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, planId]);

  if (notFound) {
    return (
      <div className={'p-6 text-sm text-muted-foreground'}>
        {t('training.plans.notFound')}
      </div>
    );
  }
  if (!plan) {
    return (
      <div className={'flex flex-1 items-center justify-center p-6'}>
        <Loader2 className={'h-6 w-6 animate-spin text-muted-foreground'} />
      </div>
    );
  }

  const fmt = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const dates =
    plan.startDate || plan.endDate
      ? `${plan.startDate ? fmt(plan.startDate) : ''} ${EN_DASH} ${plan.endDate ? fmt(plan.endDate) : ''}`.trim()
      : null;
  const edit = () => navigate(`/plans/${planId}/edit`);

  return (
    <PageContainer className={'gap-3 p-3 sm:gap-6 sm:p-6'}>
      <PageHeader
        description={plan.goal || undefined}
        icon={<ClipboardList className={'h-8 w-8 text-primary'} />}
        title={plan.name}
        actions={
          <>
            <Button
              className={'h-9'}
              onClick={() => navigate('/plans')}
              size={'sm'}
              variant={'ghost'}
            >
              <ArrowLeft className={'mr-1.5 h-4 w-4'} />
              {t('training.plans.title')}
            </Button>

            {!PLANS_IN_USE ? null : AI_ENABLED ? (
              <Button
                className={'h-9'}
                onClick={() => navigate(`/plans/${planId}/adjust`)}
                size={'sm'}
                variant={'outline'}
              >
                <Sparkles className={'mr-1.5 h-4 w-4'} />
                {t('training.adjust.open')}
              </Button>
            ) : (
              <DisabledAiControl>
                <Button
                  disabled
                  className={'h-9'}
                  size={'sm'}
                  variant={'outline'}
                >
                  <Sparkles className={'mr-1.5 h-4 w-4'} />
                  {t('training.adjust.open')}
                </Button>
              </DisabledAiControl>
            )}

            <Button className={'h-9'} onClick={edit} size={'sm'}>
              <Pencil className={'mr-1.5 h-4 w-4'} />
              {t('training.view.edit')}
            </Button>
          </>
        }
      />

      <div
        className={
          'flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground'
        }
      >
        {plan.isActive && <Badge>{t('training.plans.activeLabel')}</Badge>}
        {dates && (
          <span className={'flex items-center gap-1.5'}>
            <CalendarDays className={'h-4 w-4'} />
            {dates}
          </span>
        )}
        {plan.weeks !== null && (
          <span>{t('training.view.weeks', { count: plan.weeks })}</span>
        )}
        <span>
          {t('training.plans.daysCount', { count: plan.days.length })}
        </span>
      </div>

      {draftPending && (
        <div
          className={
            'flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm'
          }
        >
          <span>{t('training.view.draftPending')}</span>
          <Button onClick={edit} size={'sm'} variant={'outline'}>
            {t('training.view.continueEditing')}
          </Button>
        </div>
      )}

      {plan.notes.trim() && (
        <Card className={'py-4'}>
          <CardContent className={'px-4'}>
            <p className={'text-sm whitespace-pre-wrap'}>{plan.notes}</p>
          </CardContent>
        </Card>
      )}

      {plan.days.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.view.noDays')}
        </p>
      )}

      <div className={'space-y-2'}>
        {plan.days.map((day) => (
          <PlanDayView
            byId={byId}
            day={day}
            key={day.id}
            onLog={
              PLANS_IN_USE
                ? () => navigate(`/workouts/new?plan=${planId}&day=${day.id}`)
                : undefined
            }
            onStart={
              PLANS_IN_USE
                ? () => navigate(`/live?plan=${planId}&day=${day.id}`)
                : undefined
            }
          />
        ))}
      </div>
    </PageContainer>
  );
};

/** Read-only preview of a saved plan; "Edit" opens the editor. */
export const PlanViewPage = () => {
  const { planId } = useParams();

  return planId ? <PlanView key={planId} planId={planId} /> : null;
};
