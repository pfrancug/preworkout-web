import type {
  IActivityCategory,
  IExercise,
  IPlanDay,
  IPlanExercise,
  ITrainingPlanInput,
  IWorkoutExercise,
  IWorkoutInput,
  IWorkoutSet,
} from '@lib/api';
import type { ReactNode } from 'react';
import type { Blocker } from 'react-router-dom';

export interface ExerciseBadgesProps {
  exercise: IExercise;
  showMeasurement?: boolean;
  compact?: boolean;
  className?: string;
}

export interface ExerciseListProps {
  exercises: IExercise[];
  byId: Map<string, IExercise>;
  selectedId?: string | null;
  onSelect: (exercise: IExercise) => void;
  showArchived?: boolean;
  /** Extra toolbar content (e.g. "show archived" switch). */
  toolbar?: ReactNode;
  className?: string;
}

export interface ExercisePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (exercise: IExercise) => void;
}

export interface ProgressionChainProps {
  exercise: IExercise;
  byId: Map<string, IExercise>;
  onNavigate?: (exercise: IExercise) => void;
}

export interface NumberFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  integer?: boolean;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  step?: string;
}

export interface SetRowProps {
  index: number;
  set: IWorkoutSet;
  exercise: IExercise | undefined;
  onChange: (set: IWorkoutSet) => void;
  onRemove: () => void;
  /** Combo sequence; when length > 1 the row edits per-step values. */
  sequenceIds?: string[];
  byId?: Map<string, IExercise>;
}

export interface WorkoutExerciseCardProps {
  index: number;
  count: number;
  item: IWorkoutExercise;
  exercise: IExercise | undefined;
  target: IPlanExercise | undefined;
  onChange: (item: IWorkoutExercise) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  /** Exercise ids of a combo / flow done as one set (A -> B -> C) */
  sequenceIds?: string[];
  /** Library map, for the exercise cards */
  byId: Map<string, IExercise>;
  /** Superset label ("A", "B"...) shared by exercises done together */
  groupLabel?: string | null;
}

export interface PlanExerciseRowProps {
  index: number;
  count: number;
  item: IPlanExercise;
  exercise: IExercise | undefined;
  byId: Map<string, IExercise>;
  onChange: (item: IPlanExercise) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}

export interface VariantSelectProps {
  exercise: IExercise | undefined;
  value: string | null;
  onChange: (value: string | null) => void;
}

export interface DayWorkoutsProps {
  date: string;
}

export interface TermTooltipProps {
  /** Key under training.terms (i18n) */
  term: 'rpe' | 'rir';
  children: ReactNode;
}

export interface FieldProps {
  label: ReactNode;
  children: ReactNode;
  className?: string;
}

export interface ConfirmDeleteDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** Confirm button text (default: Delete) */
  confirmLabel?: string;
  /** Confirm button icon (default: trash) */
  confirmIcon?: ReactNode;
  /** Extra content under the description (e.g. a warning) */
  children?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
}

export interface PageHeaderProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
}

export interface WorkoutSessionFieldsProps {
  value: IWorkoutInput;
  categories: IActivityCategory[];
  planLabel: string | null;
  onChange: (value: IWorkoutInput) => void;
}

export interface PlanDayCardProps {
  index: number;
  count: number;
  day: IPlanDay;
  byId: Map<string, IExercise>;
  /** Shown only for days already saved (a session references a saved day). */
  onLog?: () => void;
  onChange: (day: IPlanDay) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}

export interface PlanFieldsProps {
  value: ITrainingPlanInput;
  onChange: (value: ITrainingPlanInput) => void;
}

export interface OptionSelectProps {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  /** Adds a "none" option mapping to null. */
  noneLabel?: string;
  onChange: (value: string | null) => void;
}

export interface ExerciseFormDialogProps {
  open: boolean;
  /** null = create a custom exercise. */
  exercise: IExercise | null;
  exercises: IExercise[];
  onOpenChange: (open: boolean) => void;
  onSaved: (exercise: IExercise) => void;
}

export interface ExerciseDetailsProps {
  exercise: IExercise;
  byId: Map<string, IExercise>;
  exercises: IExercise[];
  onNavigate: (exercise: IExercise) => void;
  onEdit: () => void;
  onDelete: () => void;
  className?: string;
}

export interface DraftStatusProps {
  savedAt: string | null;
  restored: boolean;
  isNew: boolean;
  onClear: () => void;
}

export interface UnsavedChangesDialogProps {
  blocker: Blocker;
}

export interface TermTextProps {
  text: string;
}

export interface ExerciseAliasesEditorProps {
  exercise: IExercise;
  /** Whole library, for collision checks */
  exercises: IExercise[];
}

export interface ExerciseRefChipProps {
  exercise: IExercise;
  byId: Map<string, IExercise>;
  className?: string;
}

export interface ExerciseSummaryProps {
  exercise: IExercise;
  byId: Map<string, IExercise>;
}

export interface ExerciseChipListProps {
  ids: string[];
  /** Fallback names (same order) for ids not in the library */
  names: string[];
  byId: Map<string, IExercise>;
  className?: string;
}

export interface ExerciseLinksProps {
  exercise: IExercise;
  /** Show at most this many links ("+N more" below) */
  limit?: number;
  className?: string;
}

export interface ExerciseMarkdownProps {
  text: string;
  streaming?: boolean;
}
