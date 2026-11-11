import type { ProposalCardProps } from './types';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { useActivePerson } from '@contexts/useActivePerson';
import { decideProposal } from '@lib/api';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ProposalChangeRow } from './ProposalChangeRow';

/** A proposal: summary, the diff, accept (selected) / reject. */
export const ProposalCard = ({ proposal }: ProposalCardProps) => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const pending = proposal.status === 'pending';
  const [selected, setSelected] = useState<boolean[]>(() =>
    proposal.changes.map(() => true),
  );
  const [busy, setBusy] = useState(false);

  const decide = async (accept: boolean) => {
    setBusy(true);
    try {
      await decideProposal(
        activePersonId,
        proposal.id,
        accept,
        selected.flatMap((on, i) => (on ? [i] : [])),
      );
      toast.success(
        t(accept ? 'training.adjust.accepted' : 'training.adjust.rejected'),
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t('common.saveError'),
      );
    } finally {
      setBusy(false);
    }
  };

  const count = selected.filter(Boolean).length;
  const accepted = new Set(proposal.accepted ?? []);

  return (
    <Card>
      <CardHeader>
        <div className={'flex flex-wrap items-center gap-2'}>
          <CardTitle className={'text-base'}>
            {new Date(proposal.createdAt).toLocaleString(i18n.language)}
          </CardTitle>

          <Badge variant={pending ? 'default' : 'secondary'}>
            {t(`training.adjust.status.${proposal.status}`)}
          </Badge>

          <span className={'text-xs text-muted-foreground'}>
            {proposal.model}
          </span>
        </div>

        <CardDescription>{proposal.summary}</CardDescription>
      </CardHeader>

      <CardContent className={'space-y-3'}>
        {proposal.changes.length === 0 && (
          <p className={'text-sm text-muted-foreground'}>
            {t('training.adjust.noChanges')}
          </p>
        )}

        {proposal.changes.map((change, i) => (
          <ProposalChangeRow
            change={change}
            checked={pending ? selected[i] : accepted.has(i) ? true : null}
            key={`${change.op}-${change.planExerciseId ?? change.newExerciseId}-${i}`}
            onCheckedChange={(on) =>
              setSelected((prev) => prev.map((v, j) => (j === i ? on : v)))
            }
          />
        ))}

        {proposal.dropped.length > 0 && (
          <div className={'text-xs text-muted-foreground'}>
            <p>{t('training.adjust.dropped')}</p>

            <ul className={'list-disc pl-5'}>
              {proposal.dropped.map((d) => (
                <li key={`${d.suggestion}-${d.reason}`}>
                  {`${d.suggestion}: ${d.reason}`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {pending && (
          <div className={'flex flex-wrap gap-2'}>
            <Button
              disabled={busy || count === 0}
              onClick={() => void decide(true)}
            >
              <Check className={'mr-2 h-4 w-4'} />
              {t('training.adjust.accept', { count })}
            </Button>

            <Button
              disabled={busy}
              onClick={() => void decide(false)}
              variant={'outline'}
            >
              <X className={'mr-2 h-4 w-4'} />
              {t('training.adjust.reject')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
