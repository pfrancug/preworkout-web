/**
 * Muscle-group taxonomy shared by the server (analytics) and the client
 * (3D map, exercise list). Mapping is hand-written, not model-generated.
 */

export const MUSCLE_GROUP_IDS = [
  'chest',
  'deltoids-front',
  'deltoids-side',
  'deltoids-rear',
  'biceps',
  'triceps',
  'forearm',
  'abs',
  'obliques',
  'trapezius',
  'upper-back',
  'lower-back',
  'gluteal',
  'hip-flexors',
  'quadriceps',
  'hamstring',
  'adductors',
  'abductors',
  'calves',
  'tibialis',
  'neck',
] as const;

export type MuscleGroupId = (typeof MUSCLE_GROUP_IDS)[number];

export interface IMuscleGroupMeta {
  id: MuscleGroupId;
  /** Physiopedia article, hand-entered. External source, no affiliation. */
  physioUrl: string;
}

export const MUSCLE_GROUPS: IMuscleGroupMeta[] = [
  { id: 'chest', physioUrl: 'https://www.physio-pedia.com/Pectoralis_Major' },
  { id: 'deltoids-front', physioUrl: 'https://www.physio-pedia.com/Deltoid' },
  { id: 'deltoids-side', physioUrl: 'https://www.physio-pedia.com/Deltoid' },
  { id: 'deltoids-rear', physioUrl: 'https://www.physio-pedia.com/Deltoid' },
  { id: 'biceps', physioUrl: 'https://www.physio-pedia.com/Biceps_Brachii' },
  { id: 'triceps', physioUrl: 'https://www.physio-pedia.com/Triceps_Brachii' },
  { id: 'forearm', physioUrl: 'https://www.physio-pedia.com/Forearm_Muscles' },
  { id: 'abs', physioUrl: 'https://www.physio-pedia.com/Rectus_Abdominis' },
  {
    id: 'obliques',
    physioUrl: 'https://www.physio-pedia.com/External_Oblique',
  },
  { id: 'trapezius', physioUrl: 'https://www.physio-pedia.com/Trapezius' },
  {
    id: 'upper-back',
    physioUrl: 'https://www.physio-pedia.com/Latissimus_Dorsi',
  },
  {
    id: 'lower-back',
    physioUrl: 'https://www.physio-pedia.com/Erector_Spinae',
  },
  { id: 'gluteal', physioUrl: 'https://www.physio-pedia.com/Gluteus_Maximus' },
  { id: 'hip-flexors', physioUrl: 'https://www.physio-pedia.com/Iliopsoas' },
  {
    id: 'quadriceps',
    physioUrl: 'https://www.physio-pedia.com/Quadriceps_Muscle',
  },
  { id: 'hamstring', physioUrl: 'https://www.physio-pedia.com/Hamstrings' },
  { id: 'adductors', physioUrl: 'https://www.physio-pedia.com/Hip_Adductors' },
  {
    id: 'abductors',
    physioUrl: 'https://www.physio-pedia.com/Tensor_Fascia_Lata',
  },
  { id: 'calves', physioUrl: 'https://www.physio-pedia.com/Gastrocnemius' },
  {
    id: 'tibialis',
    physioUrl: 'https://www.physio-pedia.com/Tibialis_Anterior',
  },
  { id: 'neck', physioUrl: 'https://www.physio-pedia.com/Sternocleidomastoid' },
];

export const MUSCLE_GROUP_SET = new Set<string>(MUSCLE_GROUP_IDS);

export const PHYSIO_URL: Record<MuscleGroupId, string> = Object.fromEntries(
  MUSCLE_GROUPS.map((g) => [g.id, g.physioUrl]),
) as Record<MuscleGroupId, string>;

interface Mapping {
  id: MuscleGroupId;
  weight: number;
}

const THIRD = 1 / 3;
const HALF = 0.5;

/** Raw `exercises.muscles` labels (lowercased) → one or more groups with weights. */
const LABEL_MAP: Record<string, Mapping[]> = {
  chest: [{ id: 'chest', weight: 1 }],
  pecs: [{ id: 'chest', weight: 1 }],
  'upper chest': [{ id: 'chest', weight: 1 }],
  'inner chest': [{ id: 'chest', weight: 1 }],
  'anterior deltoids': [{ id: 'deltoids-front', weight: 1 }],
  'anterior shoulder': [{ id: 'deltoids-front', weight: 1 }],
  'lateral deltoids': [{ id: 'deltoids-side', weight: 1 }],
  'rear deltoids': [{ id: 'deltoids-rear', weight: 1 }],
  shoulders: [
    { id: 'deltoids-front', weight: THIRD },
    { id: 'deltoids-side', weight: THIRD },
    { id: 'deltoids-rear', weight: THIRD },
  ],
  deltoids: [
    { id: 'deltoids-front', weight: THIRD },
    { id: 'deltoids-side', weight: THIRD },
    { id: 'deltoids-rear', weight: THIRD },
  ],
  'rotator cuff': [
    { id: 'deltoids-rear', weight: HALF },
    { id: 'upper-back', weight: HALF },
  ],
  biceps: [{ id: 'biceps', weight: 1 }],
  brachialis: [{ id: 'biceps', weight: 1 }],
  triceps: [{ id: 'triceps', weight: 1 }],
  forearms: [{ id: 'forearm', weight: 1 }],
  wrists: [{ id: 'forearm', weight: 1 }],
  grip: [{ id: 'forearm', weight: 1 }],
  'wrist flexors': [{ id: 'forearm', weight: 1 }],
  'wrist extensors': [{ id: 'forearm', weight: 1 }],
  abdominals: [{ id: 'abs', weight: 1 }],
  'rectus abdominis': [{ id: 'abs', weight: 1 }],
  abs: [{ id: 'abs', weight: 1 }],
  'transverse abdominis': [{ id: 'abs', weight: 1 }],
  core: [
    { id: 'abs', weight: HALF },
    { id: 'obliques', weight: HALF },
  ],
  'deep core stabilizers': [
    { id: 'abs', weight: HALF },
    { id: 'obliques', weight: HALF },
  ],
  obliques: [{ id: 'obliques', weight: 1 }],
  'serratus anterior': [{ id: 'obliques', weight: 1 }],
  intercostals: [{ id: 'obliques', weight: 1 }],
  traps: [{ id: 'trapezius', weight: 1 }],
  trapezius: [{ id: 'trapezius', weight: 1 }],
  'upper trapezius': [{ id: 'trapezius', weight: 1 }],
  'mid trapezius': [{ id: 'trapezius', weight: 1 }],
  'lower trapezius': [{ id: 'trapezius', weight: 1 }],
  neck: [
    { id: 'neck', weight: HALF },
    { id: 'trapezius', weight: HALF },
  ],
  lats: [{ id: 'upper-back', weight: 1 }],
  'upper lats': [{ id: 'upper-back', weight: 1 }],
  'mid lats': [{ id: 'upper-back', weight: 1 }],
  'middle back': [{ id: 'upper-back', weight: 1 }],
  rhomboids: [{ id: 'upper-back', weight: 1 }],
  'teres major': [{ id: 'upper-back', weight: 1 }],
  'upper back': [{ id: 'upper-back', weight: 1 }],
  'scapular stabilizers': [{ id: 'upper-back', weight: 1 }],
  'thoracic spine': [{ id: 'upper-back', weight: 1 }],
  back: [
    { id: 'upper-back', weight: HALF },
    { id: 'lower-back', weight: HALF },
  ],
  'lower back': [{ id: 'lower-back', weight: 1 }],
  'erector spinae': [{ id: 'lower-back', weight: 1 }],
  'spinal erectors': [{ id: 'lower-back', weight: 1 }],
  multifidus: [{ id: 'lower-back', weight: 1 }],
  'quadratus lumborum': [{ id: 'lower-back', weight: 1 }],
  'lumbar spine': [{ id: 'lower-back', weight: 1 }],
  glutes: [{ id: 'gluteal', weight: 1 }],
  'gluteus medius': [{ id: 'gluteal', weight: 1 }],
  piriformis: [{ id: 'gluteal', weight: 1 }],
  'hip rotators': [{ id: 'gluteal', weight: 1 }],
  'hip external rotators': [{ id: 'gluteal', weight: 1 }],
  hips: [
    { id: 'gluteal', weight: HALF },
    { id: 'hip-flexors', weight: HALF },
  ],
  'hip flexors': [{ id: 'hip-flexors', weight: 1 }],
  psoas: [{ id: 'hip-flexors', weight: 1 }],
  'rectus femoris': [
    { id: 'quadriceps', weight: HALF },
    { id: 'hip-flexors', weight: HALF },
  ],
  quadriceps: [{ id: 'quadriceps', weight: 1 }],
  quads: [{ id: 'quadriceps', weight: 1 }],
  hamstrings: [{ id: 'hamstring', weight: 1 }],
  adductors: [{ id: 'adductors', weight: 1 }],
  'hip adductors': [{ id: 'adductors', weight: 1 }],
  'inner thighs': [{ id: 'adductors', weight: 1 }],
  groin: [{ id: 'adductors', weight: 1 }],
  abductors: [{ id: 'abductors', weight: 1 }],
  calves: [{ id: 'calves', weight: 1 }],
  gastrocnemius: [{ id: 'calves', weight: 1 }],
  soleus: [{ id: 'calves', weight: 1 }],
  'achilles tendon': [{ id: 'calves', weight: 1 }],
  ankles: [{ id: 'calves', weight: 1 }],
  'tibialis anterior': [{ id: 'tibialis', weight: 1 }],
};

const normalize = (raw: string): string => raw.trim().toLowerCase();

export const mapMuscleLabel = (raw: string): Mapping[] | { other: string } => {
  const key = normalize(raw);
  if (!key) {
    return { other: raw };
  }
  if (key === 'full body') {
    return { other: raw };
  }
  const mapped = LABEL_MAP[key];
  if (mapped) {
    return mapped;
  }

  return { other: raw };
};

const isPrimaryLabel = (label: string, primary: string[]): boolean => {
  const key = normalize(label);

  return primary.some((item) => normalize(item) === key);
};

/**
 * Group weights for one exercise. Primary labels count as 1, the rest of
 * `muscles` as 0.5. If `musclesPrimary` is empty, every label counts as 1.
 * When several labels map to the same group, the maximum weight is kept.
 */
export const groupsForExercise = (
  muscles: string[],
  musclesPrimary: string[] | undefined,
): Map<MuscleGroupId, number> => {
  const primary = musclesPrimary ?? [];
  const hasPrimary = primary.length > 0;
  const labels = new Set(
    [...muscles, ...primary].map((item) => item.trim()).filter(Boolean),
  );
  const result = new Map<MuscleGroupId, number>();
  for (const label of labels) {
    const mapped = mapMuscleLabel(label);
    if ('other' in mapped) {
      continue;
    }
    const role = hasPrimary && !isPrimaryLabel(label, primary) ? 0.5 : 1;
    for (const { id, weight } of mapped) {
      result.set(id, Math.max(result.get(id) ?? 0, role * weight));
    }
  }

  return result;
};

/** Labels that do not belong to any map group (for the "other" list). */
export const unmappedLabels = (
  muscles: string[],
  musclesPrimary: string[] | undefined = [],
): string[] => {
  const labels = new Set(
    [...muscles, ...(musclesPrimary ?? [])]
      .map((item) => item.trim())
      .filter(Boolean),
  );
  const out: string[] = [];
  for (const label of labels) {
    const mapped = mapMuscleLabel(label);
    if ('other' in mapped) {
      out.push(label);
    }
  }

  return out;
};
