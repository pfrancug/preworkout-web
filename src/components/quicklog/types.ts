import type { IExercise, IQuickLogEntry, IQuickLogResult } from '@lib/api';
import type { QuickLogPick } from '@lib/quickLog';

export interface QuickLogEntryRowProps {
  entry: IQuickLogEntry;
  pick: QuickLogPick | undefined;
  /** Add the written name as an alias of the chosen exercise */
  addAlias: boolean;
  byId: Map<string, IExercise>;
  exercises: IExercise[];
  onPick: (pick: QuickLogPick | undefined) => void;
  onAddAliasChange: (value: boolean) => void;
  onOpenPicker: () => void;
}

export interface QuickLogReviewProps {
  result: IQuickLogResult;
  picks: Record<string, QuickLogPick>;
  aliases: Record<string, boolean>;
  onPick: (key: string, pick: QuickLogPick | undefined) => void;
  onAddAliasChange: (key: string, value: boolean) => void;
}
