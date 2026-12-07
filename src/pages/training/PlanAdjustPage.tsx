import type { ITrainingPlan } from '@lib/api';

import { AiDisabledBanner } from '@components/ai/AiDisabledBanner';
import { AdjustGenerator } from '@components/ai/proposals/AdjustGenerator';
import { ProposalCard } from '@components/ai/proposals/ProposalCard';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { Skeleton } from '@components/ui/skeleton';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useProposals } from '@hooks/useProposals';
import { loadPlan } from '@lib/api';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

/** AI proposals for one plan: generate, review the diff, accept / reject. */
export const PlanAdjustPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { planId = '' } = useParams();
  const { activePersonId } = useActivePerson();
  const { proposals, loading } = useProposals(planId);
  const [plan, setPlan] = useState<ITrainingPlan | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPlan(activePersonId, planId)
      .then((p) => !cancelled && setPlan(p))
      .catch(() => !cancelled && navigate('/plans'));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, planId, navigate]);

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <PageHeader
        description={plan?.name}
        icon={<Sparkles className={'h-8 w-8 text-primary'} />}
        title={t('training.adjust.title')}
        actions={
          <Button
            onClick={() => navigate(`/plans/${planId}`)}
            variant={'ghost'}
          >
            <ArrowLeft className={'mr-2 h-4 w-4'} />
            {t('training.adjust.backToPlan')}
          </Button>
        }
      />

      {!AI_ENABLED && <AiDisabledBanner />}

      <AdjustGenerator planId={planId} />

      {loading && <Skeleton className={'h-32 w-full'} />}

      {proposals.map((p) => (
        <ProposalCard key={`${p.id}-${p.status}`} proposal={p} />
      ))}
    </PageContainer>
  );
};
