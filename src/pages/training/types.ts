import type { IQuickLogResult } from '@lib/api';
import type { QuickLogPick } from '@lib/quickLog';

export interface QuickLogState {
  text: string;
  result: IQuickLogResult | null;
  picks: Record<string, QuickLogPick>;
  aliases: Record<string, boolean>;
}
