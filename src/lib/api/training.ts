import type { ResourceErrorListener } from './store';
import type {
  IExercise,
  IExerciseInput,
  ITrainingPlan,
  ITrainingPlanInput,
  ITrainingPlanSummary,
  IWorkout,
  IWorkoutInput,
  IWorkoutSource,
  IWorkoutSummary,
} from './types';

import {
  removeCachedExercise,
  syncExerciseLibrary,
  upsertCachedExercise,
} from '@lib/exercises/cache';
import { randomId } from '@lib/id';
import { sendOrEnqueue } from '@lib/outbox/outbox';

import { proposedPlanToInput } from '../../../shared/training';
import { invalidateAnalytics } from './analytics';

export { proposedPlanToInput };
import { ApiError, personPath, request } from './http';
import { invalidateResource, subscribeResource } from './store';

// Exercise library (shared by all people)

const EXERCISES_KEY = 'exercises';

const loadExercises = (): Promise<IExercise[]> => syncExerciseLibrary();

export const subscribeToExercises = (
  callback: (data: IExercise[]) => void,
  onError?: ResourceErrorListener,
): (() => void) =>
  subscribeResource(EXERCISES_KEY, loadExercises, callback, onError);

export const refreshExercises = (): Promise<void> =>
  invalidateResource(EXERCISES_KEY);

export const createExercise = async (
  input: IExerciseInput,
): Promise<IExercise> => {
  const exercise = await request<IExercise>('POST', '/exercises', input);
  await upsertCachedExercise(exercise);
  await invalidateResource(EXERCISES_KEY);

  return exercise;
};

export const updateExercise = async (
  id: string,
  input: IExerciseInput,
): Promise<IExercise> => {
  const exercise = await request<IExercise>(
    'PUT',
    `/exercises/${encodeURIComponent(id)}`,
    input,
  );
  await upsertCachedExercise(exercise);
  await invalidateResource(EXERCISES_KEY);

  return exercise;
};

/** Replace the aliases (alternative names) of an exercise; 409 on a collision. */
export const setExerciseAliases = async (
  id: string,
  aliases: string[],
): Promise<IExercise> => {
  const exercise = await request<IExercise>(
    'PUT',
    `/exercises/${encodeURIComponent(id)}/aliases`,
    { aliases },
  );
  await upsertCachedExercise(exercise);
  await invalidateResource(EXERCISES_KEY);

  return exercise;
};

export const deleteExercise = async (id: string): Promise<void> => {
  await request('DELETE', `/exercises/${encodeURIComponent(id)}`);
  await removeCachedExercise(id);
  await invalidateResource(EXERCISES_KEY);
};

// Training plans

const plansKey = (personId: string) => `plans:${personId}`;
const plansPath = (personId: string) => `${personPath(personId)}/plans`;

const loadPlans = (personId: string): Promise<ITrainingPlanSummary[]> =>
  request<ITrainingPlanSummary[]>('GET', plansPath(personId));

export const subscribeToPlans = (
  personId: string,
  callback: (data: ITrainingPlanSummary[]) => void,
  onError?: ResourceErrorListener,
): (() => void) =>
  subscribeResource(
    plansKey(personId),
    () => loadPlans(personId),
    callback,
    onError,
  );

export const loadPlan = (
  personId: string,
  planId: string,
): Promise<ITrainingPlan> =>
  request<ITrainingPlan>(
    'GET',
    `${plansPath(personId)}/${encodeURIComponent(planId)}`,
  );

export const refreshPlans = (personId: string): Promise<void> =>
  invalidateResource(plansKey(personId));

export const savePlan = async (
  personId: string,
  planId: string | null,
  input: ITrainingPlanInput,
): Promise<ITrainingPlan> => {
  const id = planId ?? input.id?.trim() ?? randomId();
  const payload: ITrainingPlanInput = { ...input, id };
  const path = planId
    ? `${plansPath(personId)}/${encodeURIComponent(id)}`
    : plansPath(personId);
  const method = planId ? 'PUT' : 'POST';
  const plan = await sendOrEnqueue(
    () => request<ITrainingPlan>(method, path, payload),
    {
      kind: 'plan',
      personId,
      key: id,
      method,
      path,
      body: payload,
    },
  );
  await invalidateResource(plansKey(personId));

  return plan;
};

export const setPlanActive = async (
  personId: string,
  planId: string,
  active: boolean,
): Promise<void> => {
  await request(
    'POST',
    `${plansPath(personId)}/${encodeURIComponent(planId)}/activate`,
    { active },
  );
  await invalidateResource(plansKey(personId));
};

export const deletePlan = async (
  personId: string,
  planId: string,
): Promise<void> => {
  await request(
    'DELETE',
    `${plansPath(personId)}/${encodeURIComponent(planId)}`,
  );
  await invalidateResource(plansKey(personId));
  await invalidateResource(workoutsKey(personId));
  await invalidateAnalytics(personId);
};

// Workout logs

const workoutsKey = (personId: string) => `workouts:${personId}`;
const workoutsPath = (personId: string) => `${personPath(personId)}/workouts`;

const loadWorkouts = (personId: string): Promise<IWorkoutSummary[]> =>
  request<IWorkoutSummary[]>('GET', workoutsPath(personId));

export const subscribeToWorkouts = (
  personId: string,
  callback: (data: IWorkoutSummary[]) => void,
  onError?: ResourceErrorListener,
): (() => void) =>
  subscribeResource(
    workoutsKey(personId),
    () => loadWorkouts(personId),
    callback,
    onError,
  );

export const refreshWorkouts = (personId: string): Promise<void> =>
  invalidateResource(workoutsKey(personId));

const notFoundAsNull = (error: unknown): null => {
  if (error instanceof ApiError && error.status === 404) {
    return null;
  }
  throw error;
};

/** Quick log source of a saved workout (null = not quick-logged). */
export const loadWorkoutSource = (
  personId: string,
  workoutId: string,
): Promise<IWorkoutSource | null> =>
  request<IWorkoutSource>(
    'GET',
    `${workoutsPath(personId)}/${encodeURIComponent(workoutId)}/source`,
  ).catch(notFoundAsNull);

/** Quick log source by id (a parse not saved as a workout yet). */
export const loadQuickLogSource = (
  personId: string,
  sourceId: string,
): Promise<IWorkoutSource | null> =>
  request<IWorkoutSource>(
    'GET',
    `${personPath(personId)}/workout-sources/${encodeURIComponent(sourceId)}`,
  ).catch(notFoundAsNull);

export const loadWorkout = (
  personId: string,
  workoutId: string,
): Promise<IWorkout> =>
  request<IWorkout>(
    'GET',
    `${workoutsPath(personId)}/${encodeURIComponent(workoutId)}`,
  );

export const saveWorkout = async (
  personId: string,
  workoutId: string | null,
  input: IWorkoutInput,
): Promise<IWorkout> => {
  const id = workoutId ?? input.id?.trim() ?? randomId();
  const payload: IWorkoutInput = { ...input, id };
  const path = workoutId
    ? `${workoutsPath(personId)}/${encodeURIComponent(id)}`
    : workoutsPath(personId);
  const method = workoutId ? 'PUT' : 'POST';
  const workout = await sendOrEnqueue(
    () => request<IWorkout>(method, path, payload),
    {
      kind: 'workout',
      personId,
      key: id,
      method,
      path,
      body: payload,
    },
  );
  await invalidateResource(workoutsKey(personId));
  await invalidateAnalytics(personId);

  return workout;
};

export const deleteWorkout = async (
  personId: string,
  workoutId: string,
): Promise<void> => {
  await request(
    'DELETE',
    `${workoutsPath(personId)}/${encodeURIComponent(workoutId)}`,
  );
  await invalidateResource(workoutsKey(personId));
  await invalidateAnalytics(personId);
};
