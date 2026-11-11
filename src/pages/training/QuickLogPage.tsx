import type { IQuickLogResult } from '@lib/api';
import type { QuickLogPick } from '@lib/quickLog';

import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { QuickLogReview } from '@components/quicklog/QuickLogReview';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Label } from '@components/ui/label';
import { Textarea } from '@components/ui/textarea';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { useAiStatus } from '@hooks/useAiStatus';
import { writeDraftNow } from '@hooks/useEditorDraft';
import { useExercises } from '@hooks/useExercises';
import { aiErrorText, streamAiSse } from '@lib/ai';
import { quickLogStreamUrl, setExerciseAliases } from '@lib/api';
import { aliasProblem } from '@lib/exerciseAliases';
import {
  applyPicks,
  effectiveEntry,
  entryKey,
  unresolvedCount,
} from '@lib/quickLog';
import { ArrowLeft, ArrowRight, Loader2, Sparkles, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

interface QuickLogState {
  text: string;
  result: IQuickLogResult | null;
  picks: Record<string, QuickLogPick>;
  aliases: Record<string, boolean>;
}

const EMPTY: QuickLogState = { text: '', result: null, picks: {}, aliases: {} };

const storageKey = (personId: string) => `preworkout:quicklog:${personId}`;

const readState = (personId: string): QuickLogState => {
  try {
    const raw = localStorage.getItem(storageKey(personId));

    return raw ? { ...EMPTY, ...(JSON.parse(raw) as QuickLogState) } : EMPTY;
  } catch {
    return EMPTY;
  }
};

/**
 * Quick log: paste shorthand notes, the AI model parses them (looking every
 * exercise up in the library), review / fix the matches, then continue in
 * the workout editor (as a draft) and save there as usual.
 */
export const QuickLogPage = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { preferences, updatePreference } = useSettings();
  const { status, refresh } = useAiStatus();
  const { exercises, byId } = useExercises();
  const [state, setState] = useState<QuickLogState>(() =>
    readState(activePersonId),
  );
  const [running, setRunning] = useState(false);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  // Nothing is lost on reload: notes, parse result and picks stay in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(activePersonId), JSON.stringify(state));
    } catch {
      // storage unavailable
    }
  }, [activePersonId, state]);

  const provider = preferences.aiProvider;
  const model =
    provider === 'local'
      ? (status?.local.activeModel ?? status?.local.model ?? '')
      : (status?.xai.model ?? '');

  const parse = async () => {
    setRunning(true);
    setError(null);
    try {
      let result: IQuickLogResult | null = null;
      await streamAiSse(
        quickLogStreamUrl(activePersonId),
        { provider, lang: i18n.language, text: state.text },
        {
          onMeta: () => {},
          onLoadingModel: setLoadingModel,
          onChunk: () => setLoadingModel(null),
          onEvent: (event) => {
            if (event.quickLog) {
              result = event.quickLog as IQuickLogResult;
            }
          },
        },
      );
      if (!result) {
        throw new Error(t('training.quickLog.noResult'));
      }
      setState((s) => ({ ...s, result, picks: {}, aliases: {} }));
    } catch (err) {
      setError(aiErrorText(err, t, model));
      void refresh();
    } finally {
      setRunning(false);
      setLoadingModel(null);
    }
  };

  const result = state.result;
  const open = result ? unresolvedCount(result, state.picks) : 0;

  const openInEditor = async () => {
    if (!result) {
      return;
    }
    setOpening(true);
    // Chosen "add as alias" names, grouped per exercise
    const additions = new Map<string, string[]>();
    for (const entry of result.entries) {
      const key = entryKey(entry);
      const eff = effectiveEntry(entry, state.picks[key]);
      const exercise = eff.id ? byId.get(eff.id) : undefined;
      if (!state.aliases[key] || !exercise) {
        continue;
      }
      if (!aliasProblem(exercises, exercise, entry.written)) {
        additions.set(exercise.id, [
          ...(additions.get(exercise.id) ?? []),
          entry.written.trim(),
        ]);
      }
    }
    for (const [id, names] of additions) {
      const exercise = byId.get(id);
      if (!exercise) {
        continue;
      }
      const unique = names.filter(
        (n, i) =>
          names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i,
      );
      await setExerciseAliases(id, [...exercise.aliases, ...unique]).catch(
        (err: unknown) =>
          toast.error(err instanceof Error ? err.message : String(err)),
      );
    }
    const workout = applyPicks(result, state.picks);
    await writeDraftNow(
      activePersonId,
      'workout',
      `new-quick-${workout.date}`,
      workout,
    );
    setState(EMPTY);
    setOpening(false);
    navigate(`/workouts/new?quick=1&date=${workout.date}`);
  };

  return (
    <div
      className={
        'mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'
      }
    >
      <PageHeader
        description={t('training.quickLog.description')}
        icon={<Zap className={'h-8 w-8 text-primary'} />}
        title={t('training.quickLog.title')}
        actions={
          <Button onClick={() => navigate('/workouts')} variant={'ghost'}>
            <ArrowLeft className={'mr-2 h-4 w-4'} />
            {t('training.workouts.title')}
          </Button>
        }
      />

      <Card>
        <CardContent className={'space-y-4'}>
          <div className={'space-y-1'}>
            <Label htmlFor={'quick-log-text'}>
              {t('training.quickLog.notes')}
            </Label>
            <Textarea
              className={'font-mono text-sm'}
              id={'quick-log-text'}
              maxLength={4000}
              placeholder={t('training.quickLog.placeholder')}
              rows={8}
              value={state.text}
              onChange={(e) =>
                setState((s) => ({ ...s, text: e.target.value }))
              }
            />
            <p className={'text-xs text-muted-foreground'}>
              {t('training.quickLog.hint')}
            </p>
          </div>

          <div className={'flex flex-wrap items-end gap-3'}>
            <div className={'space-y-1'}>
              <Label>{t('chat.provider.label')}</Label>
              <AiProviderSelect
                className={'w-56'}
                onChange={(p) => updatePreference('aiProvider', p)}
                status={status}
                value={provider}
              />
            </div>

            <Button
              disabled={running || !state.text.trim()}
              onClick={() => void parse()}
            >
              {running ? (
                <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
              ) : (
                <Sparkles className={'mr-2 h-4 w-4'} />
              )}
              {t('training.quickLog.parse')}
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

      {result && (
        <>
          <QuickLogReview
            aliases={state.aliases}
            picks={state.picks}
            result={result}
            onAddAliasChange={(key, value) =>
              setState((s) => ({
                ...s,
                aliases: { ...s.aliases, [key]: value },
              }))
            }
            onPick={(key, pick) =>
              setState((s) => {
                const picks = { ...s.picks };
                if (pick) {
                  picks[key] = pick;
                } else {
                  delete picks[key];
                }

                return { ...s, picks };
              })
            }
          />

          <div className={'flex flex-wrap items-center gap-3'}>
            <Button
              disabled={open > 0 || opening}
              onClick={() => void openInEditor()}
            >
              {opening ? (
                <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
              ) : (
                <ArrowRight className={'mr-2 h-4 w-4'} />
              )}
              {t('training.quickLog.openEditor')}
            </Button>
            {open > 0 && (
              <span className={'text-sm text-amber-600'}>
                {t('training.quickLog.unresolved', { count: open })}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
