import type { WorkoutSourceCardProps } from './types';

import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { useExercises } from '@hooks/useExercises';
import { sourceMapping } from '@lib/workoutSource';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SourceMappingTable } from './SourceMappingTable';

/**
 * "Source" of a quick-logged workout (read only): the pasted notes, which
 * provider / model parsed them and when, and how each written name and its
 * sets ended up in the saved workout (changes by the owner highlighted).
 */
export const WorkoutSourceCard = ({
  source,
  compareTo,
  unsaved,
}: WorkoutSourceCardProps) => {
  const { t, i18n } = useTranslation();
  const { byId } = useExercises();
  const [open, setOpen] = useState(false);
  const rows = sourceMapping(source, compareTo);
  const edited = rows.filter(
    (r) => r.status !== 'same' && r.status !== 'pending',
  ).length;
  const time = (iso: string) =>
    new Date(iso).toLocaleString(i18n.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  return (
    <Card className={'py-3'}>
      <CardContent className={'space-y-3 px-4'}>
        <Button
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          variant={'ghost'}
          className={
            'h-auto w-full justify-start gap-2 px-0 hover:bg-transparent'
          }
        >
          {open ? (
            <ChevronDown className={'h-4 w-4'} />
          ) : (
            <ChevronRight className={'h-4 w-4'} />
          )}
          <FileText className={'h-4 w-4 text-primary'} />
          <span className={'font-medium'}>{t('training.source.title')}</span>
          <span
            className={'truncate text-xs font-normal text-muted-foreground'}
          >
            {t('training.source.summary', {
              model: source.model,
              provider: t(`training.source.provider.${source.provider}`, {
                defaultValue: source.provider,
              }),
              time: time(source.createdAt),
            })}
            {edited > 0 &&
              ` · ${t('training.source.edited', { count: edited })}`}
          </span>
        </Button>

        {open && (
          <div className={'space-y-3'}>
            <dl
              className={
                'grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted-foreground'
              }
            >
              <dt>{t('training.source.parsedBy')}</dt>
              <dd>{`${source.provider} · ${source.model}`}</dd>
              <dt>{t('training.source.parsedAt')}</dt>
              <dd>{time(source.createdAt)}</dd>
              <dt>{t('training.source.savedAt')}</dt>
              <dd>
                {source.linkedAt
                  ? time(source.linkedAt)
                  : t('training.source.notSaved')}
              </dd>
            </dl>

            <div className={'space-y-1'}>
              <p className={'text-xs font-medium'}>
                {t('training.source.original')}
              </p>
              <pre
                className={
                  'max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap'
                }
              >
                {source.sourceText}
              </pre>
            </div>

            {source.aiOutput.warnings.length > 0 && (
              <ul className={'list-disc pl-5 text-xs text-amber-600'}>
                {source.aiOutput.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}

            <div className={'space-y-1'}>
              <p className={'text-xs font-medium'}>
                {t('training.source.mapping')}
              </p>
              <SourceMappingTable byId={byId} rows={rows} />
              <p className={'text-xs text-muted-foreground'}>
                {unsaved
                  ? t('training.source.unsavedNote')
                  : t('training.source.firstSaveNote')}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
