import type {
  IExercise,
  IPlanDay,
  IPlanExercise,
  IWorkoutExercise,
  IWorkoutSet,
} from '@lib/api';
import type { ViewUnits } from '@lib/workoutView';

export interface SetChipProps {
  set: IWorkoutSet;
  /** 1-based set number */
  n: number;
  units: ViewUnits;
}

export interface WorkoutExerciseViewProps {
  item: IWorkoutExercise;
  /** 1-based position in the workout */
  n: number;
  byId: Map<string, IExercise>;
  units: ViewUnits;
  /** Plan target text, if logged from a plan day */
  target?: string | null;
}

export interface ExerciseNameProps {
  id: string;
  byId: Map<string, IExercise>;
}

export interface PlanDayViewProps {
  day: IPlanDay;
  byId: Map<string, IExercise>;
  onLog?: () => void;
  /** Start this day as a live workout */
  onStart?: () => void;
}

export interface PlanExerciseViewProps {
  item: IPlanExercise;
  n: number;
  byId: Map<string, IExercise>;
}
