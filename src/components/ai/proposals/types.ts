import type { IPlanChange, IPlanProposal } from '@lib/api';

export interface ProposalCardProps {
  proposal: IPlanProposal;
}

export interface ProposalChangeRowProps {
  change: IPlanChange;
  /** null = read-only (decided proposal) */
  checked: boolean | null;
  onCheckedChange: (checked: boolean) => void;
}

export interface AdjustGeneratorProps {
  planId: string;
}
