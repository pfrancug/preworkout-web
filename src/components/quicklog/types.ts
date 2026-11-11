import type {
  IExercise,
  IQuickLogEntry,
  IQuickLogResult,
  IWorkoutInput,
  IWorkoutSource,
} from '@lib/api';
import type { QuickLogPick } from '@lib/quickLog';
import type { SourceMappingRow } from '@lib/workoutSource';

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

export interface WorkoutSourceCardProps {
  source: IWorkoutSource;
  /** Saved snapshot, or the editor state of a workout not saved yet */
  compareTo: IWorkoutInput | null;
  /** True when `compareTo` is the unsaved editor state */
  unsaved: boolean;
}

export interface SourceMappingTableProps {
  rows: SourceMappingRow[];
  byId: Map<string, IExercise>;
}
