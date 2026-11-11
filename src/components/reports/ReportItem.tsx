import type { ReportItemProps } from './types';
import type { IAiReport } from '@lib/api';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { EN_DASH } from '@constants/display';
import { useActivePerson } from '@contexts/useActivePerson';
import { deleteReport, loadReport } from '@lib/api';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Markdown } from './Markdown';

/** One saved report: header row, content loaded when opened. */
export const ReportItem = ({
  report,
  defaultOpen = false,
}: ReportItemProps) => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const [open, setOpen] = useState(defaultOpen);
  const [full, setFull] = useState<IAiReport | null>(null);

  useEffect(() => {
    if (!open || full) {
      return;
    }
    let cancelled = false;
    loadReport(activePersonId, report.id)
      .then((r) => !cancelled && setFull(r))
      .catch(() => !cancelled && toast.error(t('reports.loadError')));

    return () => {
      cancelled = true;
    };
  }, [open, full, activePersonId, report.id, t]);

  const toggle = () => setOpen((v) => !v);

  const remove = async () => {
    try {
      await deleteReport(activePersonId, report.id);
    } catch {
      toast.error(t('common.saveError'));
    }
  };

  const created = new Date(report.createdAt).toLocaleString(i18n.language);

  return (
    <Card className={'gap-0 py-0'}>
      <CardContent className={'px-4 py-3'}>
        <div className={'flex items-center gap-3'}>
          <button
            className={'flex flex-1 items-center gap-2 text-left'}
            onClick={toggle}
            type={'button'}
          >
            {open ? (
              <ChevronDown className={'h-4 w-4 shrink-0'} />
            ) : (
              <ChevronRight className={'h-4 w-4 shrink-0'} />
            )}

            <Badge variant={'secondary'}>
              {t(`reports.types.${report.type}`)}
            </Badge>

            <span className={'text-sm font-medium tabular-nums'}>
              {`${report.dateFrom} ${EN_DASH} ${report.dateTo}`}
            </span>

            <span className={'hidden text-xs text-muted-foreground sm:inline'}>
              {`${created}, ${report.model}`}
            </span>
          </button>

          <Button
            aria-label={t('reports.delete')}
            onClick={() => void remove()}
            size={'icon'}
            variant={'ghost'}
          >
            <Trash2 className={'h-4 w-4'} />
          </Button>
        </div>

        {open && (
          <div className={'mt-3 border-t pt-3'}>
            {full ? (
              <Markdown text={full.content} />
            ) : (
              <p className={'text-sm text-muted-foreground'}>
                {t('reports.loading')}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
