import type { ReportGeneratedProps } from './types';
import type { IAiReport, IAiReportRequest, ReportType } from '@lib/api';

import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { Label } from '@components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { Textarea } from '@components/ui/textarea';
import { REPORT_RANGE_DAYS, REPORT_TYPES } from '@constants/ai';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { useAiStatus } from '@hooks/useAiStatus';
import { aiErrorText, streamAiSse } from '@lib/ai';
import { refreshReports, reportsStreamUrl } from '@lib/api';
import { Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Markdown } from './Markdown';

const DEFAULT_DAYS: Record<ReportType, number> = {
  evaluate: 7,
  cycle_summary: 0,
  nutrition_summary: 28,
};

/** Pick a report type + range, stream the answer, save it to the list. */
export const ReportGenerator = ({ onGenerated }: ReportGeneratedProps) => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const { preferences, updatePreference } = useSettings();
  const { status, refresh } = useAiStatus();
  const [type, setType] = useState<ReportType>('evaluate');
  const [days, setDays] = useState(DEFAULT_DAYS.evaluate);
  const [focus, setFocus] = useState('');
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provider = preferences.aiProvider;
  const model =
    provider === 'local'
      ? (status?.local.activeModel ?? status?.local.model ?? '')
      : (status?.xai.model ?? '');

  const generate = async () => {
    if (!AI_ENABLED) {
      return;
    }
    setRunning(true);
    setText('');
    setError(null);
    const body: IAiReportRequest = {
      type,
      provider,
      lang: i18n.language,
      ...(days > 0 ? { days } : {}),
      ...(focus.trim() ? { focus: focus.trim() } : {}),
    };
    try {
      await streamAiSse(reportsStreamUrl(activePersonId), body, {
        onMeta: () => {},
        onLoadingModel: setLoadingModel,
        onChunk: (full) => {
          setLoadingModel(null);
          setText(full);
        },
        onEvent: (event) => {
          if (event.report) {
            onGenerated(event.report as IAiReport);
          }
        },
      });
      setText('');
      await refreshReports(activePersonId);
    } catch (err) {
      setError(aiErrorText(err, t, model));
      void refresh();
    } finally {
      setRunning(false);
      setLoadingModel(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reports.new.title')}</CardTitle>

        <CardDescription>{t('reports.new.description')}</CardDescription>
      </CardHeader>

      <CardContent className={'space-y-4'}>
        <fieldset className={'space-y-4'} disabled={!AI_ENABLED}>
        <div className={'grid gap-4 sm:grid-cols-3'}>
          <div className={'space-y-1'}>
            <Label>{t('reports.new.type')}</Label>

            <Select
              value={type}
              onValueChange={(v) => {
                setType(v as ReportType);
                setDays(DEFAULT_DAYS[v as ReportType]);
              }}
            >
              <SelectTrigger className={'w-full'}>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                {REPORT_TYPES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`reports.types.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className={'space-y-1'}>
            <Label>{t('reports.new.range')}</Label>

            <Select
              onValueChange={(v) => setDays(Number(v))}
              value={String(days)}
            >
              <SelectTrigger className={'w-full'}>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                {REPORT_RANGE_DAYS.filter(
                  (d) => d > 0 || type === 'cycle_summary',
                ).map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d > 0
                      ? t('dashboard.analytics.lastDays', { days: d })
                      : t('reports.new.planCycle')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className={'space-y-1'}>
            <Label>{t('chat.provider.label')}</Label>

            <AiProviderSelect
              className={'w-full'}
              onChange={(p) => updatePreference('aiProvider', p)}
              status={status}
              value={provider}
            />
          </div>
        </div>

        <div className={'space-y-1'}>
          <Label htmlFor={'report-focus'}>{t('reports.new.focus')}</Label>

          <Textarea
            id={'report-focus'}
            maxLength={1000}
            onChange={(e) => setFocus(e.target.value)}
            placeholder={t('reports.new.focusPlaceholder')}
            rows={2}
            value={focus}
          />
        </div>

        <Button disabled={!AI_ENABLED || running} onClick={() => void generate()}>
          {running ? (
            <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
          ) : (
            <Sparkles className={'mr-2 h-4 w-4'} />
          )}
          {t('reports.new.generate')}
        </Button>

        {loadingModel && (
          <p className={'text-xs text-muted-foreground'}>
            {t('chat.loadingModel', { model: loadingModel })}
          </p>
        )}

        {running && !loadingModel && !text && (
          <p className={'text-xs text-muted-foreground'}>
            {t('reports.new.waiting', { model })}
          </p>
        )}

        {text && <Markdown streaming={running} text={text} />}

        {error && <p className={'text-sm text-destructive'}>{error}</p>}
        </fieldset>
      </CardContent>
    </Card>
  );
};
