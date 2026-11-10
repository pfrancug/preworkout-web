import type { IAnalyticsSummary } from '@lib/api';
import type { LucideIcon } from 'lucide-react';

export interface StatCardProps {
  title: string;
  icon: LucideIcon;
  value: string | null;
  lines: (string | null)[];
}

export interface SummaryCardsProps {
  summary: IAnalyticsSummary;
}

export interface ExerciseProgressCardProps {
  summary: IAnalyticsSummary;
}
