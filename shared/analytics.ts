/**
 * Code-computed statistics (server/analytics) shared with the frontend and
 * handed to the AI as facts. Pure types only.
 */

export interface IDateRange {
  /** YYYY-MM-DD, inclusive */
  from: string;
  /** YYYY-MM-DD, inclusive */
  to: string;
  days: number;
}

export interface IWeightTrend {
  entries: number;
  latest: { date: string; weight: number } | null;
  /** Mean of the entries in the last 7 days of the range */
  avg7: number | null;
  /** Mean of the 7 days before that */
  avgPrev7: number | null;
  /** Linear regression slope over the range, kg per week (needs >= 3 entries) */
  ratePerWeek: number | null;
  /** Last minus first entry in the range */
  change: number | null;
  min: number | null;
  max: number | null;
}

export interface IMacroAverages {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

export interface INutritionSummary {
  /** Days with kcal logged */
  loggedDays: number;
  /** loggedDays / range days, 0-100 */
  adherencePct: number;
  /** Averages over logged days only */
  avg: IMacroAverages;
  /** Average protein / latest weight */
  proteinPerKg: number | null;
  /** Days marked as completed in the diary */
  completedDays: number;
  /** Saved daily goal, null when none is set */
  goal: INutritionGoal | null;
  /**
   * % of logged days within ±10% of the goal in force on that day, per value
   * (null: no goal for it in the range)
   */
  withinGoalPct: IMacroAverages;
  /** Goal changes that start inside the range (0 = one goal for the whole range) */
  goalChanges: number;
}

/** Daily nutrition goal of a person (kcal, macros in g); null = not set. */
export interface INutritionGoalInput {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

export interface INutritionGoal extends INutritionGoalInput {
  updatedAt: string;
}

export interface ICategoryCount {
  name: string;
  count: number;
}

export interface ITrainingSummary {
  /** Activities as on the calendar: entries + workouts, a linked pair counted once */
  activities: number;
  activitiesPerWeek: number;
  byCategory: ICategoryCount[];
  /** Logged workout sessions (workout log) */
  workouts: number;
  workoutMinutes: number;
  avgWorkoutRpe: number | null;
  /** Distinct days with an activity or a workout */
  trainingDays: number;
  /** Longest run of days without training inside the range */
  longestGapDays: number;
  lastTrainingDate: string | null;
}

export interface IExerciseBest {
  maxReps: number | null;
  maxHoldSeconds: number | null;
  /** Max added load (kg) on a working set */
  maxWeightKg: number | null;
  totalReps: number;
  totalHoldSeconds: number;
  /** Sum of reps x added kg */
  volumeKg: number;
  sets: number;
  sessions: number;
}

export interface IExerciseProgress {
  exerciseId: string;
  name: string;
  measurement: string;
  lastDate: string;
  current: IExerciseBest;
  /** Same-length period right before the range (null when nothing logged) */
  previous: IExerciseBest | null;
}

export interface IAnalyticsSummary {
  range: IDateRange;
  weight: IWeightTrend;
  nutrition: INutritionSummary;
  training: ITrainingSummary;
  exercises: IExerciseProgress[];
}

export interface ICycleReport {
  current: IAnalyticsSummary;
  previous: Omit<IAnalyticsSummary, 'exercises'>;
}

/** One saved version of the goal; all values null = goal removed from that date. */
export interface INutritionGoalVersion extends INutritionGoalInput {
  /** YYYY-MM-DD */
  validFrom: string;
}

export type MuscleMetric = 'sets' | 'days' | 'reps' | 'volume';

export interface IMuscleExerciseStat {
  id: string;
  name: string;
  sets: number;
}

export interface IMuscleGroupStat {
  id: string;
  value: number;
  perWeek: number;
  share: number;
  sets: number;
  days: number;
  exercises: IMuscleExerciseStat[];
}

export interface IMuscleOtherStat {
  muscle: string;
  sets: number;
}

export interface IMuscleBalance {
  range: IDateRange;
  metric: MuscleMetric;
  hasPrimarySplit: boolean;
  groups: IMuscleGroupStat[];
  other: IMuscleOtherStat[];
  unmapped: string[];
  totals: { sets: number; workouts: number };
}
