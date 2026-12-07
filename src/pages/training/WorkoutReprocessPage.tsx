import type { IQuickLogResult, IWorkout, IWorkoutInput } from '@lib/api';
import type { QuickLogPick } from '@lib/quickLog';

import { AiDisabledBanner } from '@components/ai/AiDisabledBanner';
import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { QuickLogReview } from '@components/ai/quicklog/QuickLogReview';
import { PageContainer } from '@components/PageContainer';
import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Label } from '@components/ui/label';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { useAiStatus } from '@hooks/useAiStatus';
import { dropDraftNow } from '@hooks/useEditorDraft';
import { useExercises } from '@hooks/useExercises';
import { useWorkoutSource } from '@hooks/useWorkoutSource';
import { aiErrorText, streamAiSse } from '@lib/ai';
import { loadWorkout, quickLogStreamUrl, saveWorkout } from '@lib/api';
import { applyPicks, sameWorkoutContent, unresolvedCount } from '@lib/quickLog';
import { saveQuickLogAliases } from '@lib/quickLogAliases';
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

/**
 * The parsed note replaces the workout's content in place: same workout id,
 * date, calendar link, category, plan day and session RPE. An empty title /
 * length from the parse keeps the current one.
 */
const overwriteInput = (
  current: IWorkout,
  parsed: IWorkoutInput,
): IWorkoutInput => ({
  date: current.date,
  title: parsed.title.trim() || current.title,
  categoryId: current.categoryId,
  calendarEntryId: current.calendarEntryId,
  planDayId: current.planDayId,
  durationMin: parsed.durationMin ?? current.durationMin,
  rpe: current.rpe,
  notes: parsed.notes,
  exercises: parsed.exercises,
});

const Reprocess = ({ workoutId }: { workoutId: string }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { preferences, updatePreference } = useSettings();
  const { status, refresh } = useAiStatus();
  const { exercises, byId } = useExercises();
  const source = useWorkoutSource(activePersonId, workoutId, null);
  const [workout, setWorkout] = useState<IWorkout | null>(null);
  const [result, setResult] = useState<IQuickLogResult | null>(null);
  const [picks, setPicks] = useState<Record<string, QuickLogPick>>({});
  const [aliases, setAliases] = useState<Record<string, boolean>>({});
  const [running, setRunning] = useState(false);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadWorkout(activePersonId, workoutId)
      .then((w) => !cancelled && setWorkout(w))
      .catch(() => !cancelled && setError(t('training.workouts.notFound')));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, workoutId, t]);

  const provider = preferences.aiProvider;
  const model =
    provider === 'local'
      ? (status?.local.activeModel ?? status?.local.model ?? '')
      : (status?.xai.model ?? '');

  const parse = async () => {
    if (!AI_ENABLED) {
      return;
    }
    setRunning(true);
    setError(null);
    try {
      let parsed: IQuickLogResult | null = null;
      await streamAiSse(
        quickLogStreamUrl(activePersonId),
        { provider, lang: i18n.language, workoutId },
        {
          onMeta: () => {},
          onLoadingModel: setLoadingModel,
          onChunk: () => setLoadingModel(null),
          onEvent: (event) => {
            if (event.quickLog) {
              parsed = event.quickLog as IQuickLogResult;
            }
          },
        },
      );
      if (!parsed) {
        throw new Error(t('training.quickLog.noResult'));
      }
      setResult(parsed);
      setPicks({});
      setAliases({});
    } catch (err) {
      setError(aiErrorText(err, t, model));
      void refresh();
    } finally {
      setRunning(false);
      setLoadingModel(null);
    }
  };

  const overwrite = async () => {
    if (!result || !workout) {
      return;
    }
    await saveQuickLogAliases(result, picks, aliases, exercises, byId);
    try {
      await saveWorkout(
        activePersonId,
        workoutId,
        overwriteInput(workout, applyPicks(result, picks)),
      );
      // An editor draft of the old content would bring it back
      await dropDraftNow(activePersonId, 'workout', workoutId);
      toast.success(t('training.reprocess.done'));
      navigate(`/workouts/${workoutId}`, { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setConfirming(false);
    }
  };

  if (!workout && !error) {
    return (
      <div className={'flex flex-1 items-center justify-center p-6'}>
        <Loader2 className={'h-6 w-6 animate-spin text-muted-foreground'} />
      </div>
    );
  }

  const open = result ? unresolvedCount(result, picks) : 0;
  // Changed since its first save (the snapshot in the source record)
  const editedManually =
    !!workout &&
    !!source?.finalSnapshot &&
    !sameWorkoutContent(workout, source.finalSnapshot);

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <PageHeader
        description={t('training.reprocess.description')}
        icon={<RefreshCw className={'h-8 w-8 text-primary'} />}
        actions={
          <Button
            onClick={() => navigate(`/workouts/${workoutId}`)}
            variant={'ghost'}
          >
            <ArrowLeft className={'mr-2 h-4 w-4'} />
            {t('training.view.preview')}
          </Button>
        }
        title={t('training.reprocess.title', {
          title: workout?.title || t('training.workouts.untitled'),
        })}
      />

      {!AI_ENABLED && <AiDisabledBanner />}

      {!source ? (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.reprocess.noSource')}
        </p>
      ) : (
        <Card>
          <CardContent className={'space-y-4'}>
            <div className={'space-y-1'}>
              <Label>{t('training.reprocess.note')}</Label>
              <pre
                className={
                  'max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-sm whitespace-pre-wrap'
                }
              >
                {source.sourceText}
              </pre>
              <p className={'text-xs text-muted-foreground'}>
                {t('training.reprocess.noteHint')}
              </p>
            </div>

            <div className={'flex flex-wrap items-end gap-3'}>
              <div className={'space-y-1'}>
                <Label>{t('chat.provider.label')}</Label>
                <AiProviderSelect
                  className={'w-56'}
                  disabled={!AI_ENABLED}
                  onChange={(p) => updatePreference('aiProvider', p)}
                  status={status}
                  value={provider}
                />
              </div>

              <Button
                disabled={!AI_ENABLED || running}
                onClick={() => void parse()}
              >
                {running ? (
                  <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
                ) : (
                  <Sparkles className={'mr-2 h-4 w-4'} />
                )}
                {t('training.reprocess.run')}
              </Button>
            </div>

            {loadingModel && (
              <p className={'text-xs text-muted-foreground'}>
                {t('chat.loadingModel', { model: loadingModel })}
              </p>
            )}

            {running && !loadingModel && (
              <p className={'text-xs text-muted-foreground'}>
                {t('training.quickLog.parsing', { model })}
              </p>
            )}

            {error && <p className={'text-sm text-destructive'}>{error}</p>}
          </CardContent>
        </Card>
      )}

      {result && workout && (
        <>
          <QuickLogReview
            aliases={aliases}
            picks={picks}
            result={result}
            onAddAliasChange={(key, value) =>
              setAliases((a) => ({ ...a, [key]: value }))
            }
            onPick={(key, pick) =>
              setPicks((p) => {
                const next = { ...p };
                if (pick) {
                  next[key] = pick;
                } else {
                  delete next[key];
                }

                return next;
              })
            }
          />

          <div className={'flex flex-wrap items-center gap-3'}>
            <Button disabled={open > 0} onClick={() => setConfirming(true)}>
              <Save className={'mr-2 h-4 w-4'} />
              {t('training.reprocess.overwrite')}
            </Button>
            {open > 0 && (
              <span className={'text-sm text-amber-600'}>
                {t('training.quickLog.unresolved', { count: open })}
              </span>
            )}
          </div>
        </>
      )}

      <ConfirmDeleteDialog
        confirmIcon={<Save className={'mr-2 h-4 w-4'} />}
        confirmLabel={t('training.reprocess.overwrite')}
        description={t('training.reprocess.confirm')}
        onConfirm={overwrite}
        onOpenChange={setConfirming}
        open={confirming}
        title={t('training.reprocess.confirmTitle')}
      >
        {editedManually && (
          <p
            className={
              'flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm'
            }
          >
            <AlertTriangle
              className={'mt-0.5 h-4 w-4 shrink-0 text-amber-600'}
            />
            {t('training.reprocess.editedWarning')}
          </p>
        )}
      </ConfirmDeleteDialog>
    </PageContainer>
  );
};

/** Re-run the quick-log parse on a workout's stored note and overwrite it. */
export const WorkoutReprocessPage = () => {
  const { workoutId } = useParams();

  return workoutId ? <Reprocess key={workoutId} workoutId={workoutId} /> : null;
};
