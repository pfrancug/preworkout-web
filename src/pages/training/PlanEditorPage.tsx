import type { ITrainingPlanInput } from '@lib/api';

import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { PageHeader } from '@components/training/PageHeader';
import { PlanDayCard } from '@components/training/PlanDayCard';
import { PlanFields } from '@components/training/PlanFields';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { useActivePerson } from '@contexts/useActivePerson';
import { useExercises } from '@hooks/useExercises';
import { deletePlan, loadPlan, savePlan, setPlanActive } from '@lib/api';
import { emptyPlan, emptyPlanDay, moveItem } from '@lib/training';
import {
  ArrowLeft,
  ClipboardList,
  Loader2,
  Plus,
  Power,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

const PlanEditor = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { planId } = useParams();
  const { activePersonId } = useActivePerson();
  const { byId } = useExercises();

  const isNew = !planId;
  const [draft, setDraft] = useState<ITrainingPlanInput | null>(
    isNew ? emptyPlan() : null,
  );
  /** Day ids persisted on the server ("Log this day" needs a saved day). */
  const [savedDayIds, setSavedDayIds] = useState<Set<string>>(new Set());
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!planId) {
      return;
    }
    let cancelled = false;
    loadPlan(activePersonId, planId)
      .then((plan) => {
        if (!cancelled) {
          setDraft(plan);
          setSavedDayIds(new Set(plan.days.map((d) => d.id)));
        }
      })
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
  if (!draft) {
    return (
      <div className={'flex flex-1 items-center justify-center p-6'}>
        <Loader2 className={'h-6 w-6 animate-spin text-muted-foreground'} />
      </div>
    );
  }

  const setDays = (days: ITrainingPlanInput['days']) =>
    setDraft({ ...draft, days });

  const handleSave = async () => {
    if (!draft.name.trim()) {
      toast.error(t('training.plans.nameRequired'));

      return;
    }
    setSaving(true);
    try {
      const saved = await savePlan(activePersonId, planId ?? null, draft);
      toast.success(t('training.plans.saved'));
      if (isNew) {
        navigate(`/plans/${saved.id}`, { replace: true });
      } else {
        setDraft(saved);
        setSavedDayIds(new Set(saved.days.map((d) => d.id)));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    if (!planId) {
      setDraft({ ...draft, isActive: !draft.isActive });

      return;
    }
    try {
      await setPlanActive(activePersonId, planId, !draft.isActive);
      setDraft({ ...draft, isActive: !draft.isActive });
      toast.success(
        draft.isActive
          ? t('training.plans.deactivated')
          : t('training.plans.activated'),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDelete = async () => {
    if (!planId) {
      return;
    }
    await deletePlan(activePersonId, planId);
    toast.success(t('training.plans.deleted'));
    navigate('/plans');
  };

  return (
    <div
      className={
        'mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'
      }
    >
      <PageHeader
        icon={<ClipboardList className={'h-8 w-8 text-primary'} />}
        actions={
          <>
            <Button onClick={() => navigate('/plans')} variant={'ghost'}>
              <ArrowLeft className={'mr-2 h-4 w-4'} />
              {t('training.plans.title')}
            </Button>

            <Button
              onClick={toggleActive}
              variant={draft.isActive ? 'secondary' : 'outline'}
            >
              <Power className={'mr-2 h-4 w-4'} />
              {draft.isActive
                ? t('training.plans.deactivate')
                : t('training.plans.activate')}
            </Button>

            {!isNew && (
              <Button
                onClick={() => navigate(`/plans/${planId}/adjust`)}
                variant={'outline'}
              >
                <Sparkles className={'mr-2 h-4 w-4'} />
                {t('training.adjust.open')}
              </Button>
            )}

            {!isNew && (
              <Button
                className={'text-destructive'}
                onClick={() => setConfirmDelete(true)}
                variant={'outline'}
              >
                <Trash2 className={'mr-2 h-4 w-4'} />
                {t('common.delete')}
              </Button>
            )}

            <Button disabled={saving} onClick={handleSave}>
              {saving ? (
                <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
              ) : (
                <Save className={'mr-2 h-4 w-4'} />
              )}
              {t('common.save')}
            </Button>
          </>
        }
        title={
          isNew ? t('training.plans.newTitle') : t('training.plans.editTitle')
        }
      />

      <Card className={'py-4'}>
        <CardContent className={'space-y-3 px-4'}>
          {draft.isActive && <Badge>{t('training.plans.activeLabel')}</Badge>}
          <PlanFields onChange={setDraft} value={draft} />
        </CardContent>
      </Card>

      {draft.days.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.plans.noDays')}
        </p>
      )}

      <div className={'space-y-3'}>
        {draft.days.map((day, index) => (
          <PlanDayCard
            byId={byId}
            count={draft.days.length}
            day={day}
            index={index}
            key={day.id}
            onMove={(dir) => setDays(moveItem(draft.days, index, dir))}
            onRemove={() => setDays(draft.days.filter((d) => d.id !== day.id))}
            onChange={(updated) =>
              setDays(
                draft.days.map((d) => (d.id === updated.id ? updated : d)),
              )
            }
            onLog={
              planId && savedDayIds.has(day.id)
                ? () => navigate(`/workouts/new?plan=${planId}&day=${day.id}`)
                : undefined
            }
          />
        ))}
      </div>

      <Button
        className={'self-start'}
        variant={'outline'}
        onClick={() =>
          setDays([
            ...draft.days,
            emptyPlanDay(
              t('training.plans.dayDefault', { n: draft.days.length + 1 }),
            ),
          ])
        }
      >
        <Plus className={'mr-2 h-4 w-4'} />
        {t('training.plans.addDay')}
      </Button>

      <ConfirmDeleteDialog
        description={t('training.plans.deleteConfirm', { name: draft.name })}
        onConfirm={handleDelete}
        onOpenChange={setConfirmDelete}
        open={confirmDelete}
        title={t('training.plans.deleteTitle')}
      />
    </div>
  );
};

/** Create or edit a training plan; keyed by route for a fresh draft. */
export const PlanEditorPage = () => {
  const { planId } = useParams();

  return <PlanEditor key={planId ?? 'new'} />;
};
