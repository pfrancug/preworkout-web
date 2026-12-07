import type { IActivityCategory } from '@lib/api';
import type { TFunction } from 'i18next';

import {
  Bike,
  CircleEllipsis,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Mountain,
  MoveHorizontal,
  PersonStanding,
  Rocket,
  SkipForward,
  Snowflake,
  Sword,
  Target,
  Timer,
  Trophy,
  Volleyball,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';

export const AVAILABLE_ICONS = [
  {
    id: 'dumbbell',
    icon: Dumbbell,
    labelKey: 'settings.categories.icons.dumbbell',
  },
  {
    id: 'footprints',
    icon: Footprints,
    labelKey: 'settings.categories.icons.running',
  },
  {
    id: 'bike',
    icon: Bike,
    labelKey: 'settings.categories.icons.cycling',
  },
  {
    id: 'waves',
    icon: Waves,
    labelKey: 'settings.categories.icons.swimming',
  },
  {
    id: 'heart-pulse',
    icon: HeartPulse,
    labelKey: 'settings.categories.icons.cardio',
  },
  {
    id: 'flame',
    icon: Flame,
    labelKey: 'settings.categories.icons.hiit',
  },
  {
    id: 'mountain',
    icon: Mountain,
    labelKey: 'settings.categories.icons.climbing',
  },
  {
    id: 'stretching',
    icon: PersonStanding,
    labelKey: 'settings.categories.icons.yoga',
  },
  {
    id: 'sword',
    icon: Sword,
    labelKey: 'settings.categories.icons.martialArts',
  },
  {
    id: 'trophy',
    icon: Trophy,
    labelKey: 'settings.categories.icons.competition',
  },
  {
    id: 'volleyball',
    icon: Volleyball,
    labelKey: 'settings.categories.icons.ballSports',
  },
  {
    id: 'timer',
    icon: Timer,
    labelKey: 'settings.categories.icons.timedWorkout',
  },
  {
    id: 'zap',
    icon: Zap,
    labelKey: 'settings.categories.icons.powerTraining',
  },
  {
    id: 'target',
    icon: Target,
    labelKey: 'settings.categories.icons.precision',
  },
  {
    id: 'wind',
    icon: Wind,
    labelKey: 'settings.categories.icons.breathing',
  },
  {
    id: 'snowflake',
    icon: Snowflake,
    labelKey: 'settings.categories.icons.coldExposure',
  },
  {
    id: 'rocket',
    icon: Rocket,
    labelKey: 'settings.categories.icons.sprint',
  },
  {
    id: 'skip',
    icon: SkipForward,
    labelKey: 'settings.categories.icons.restDay',
  },
  {
    id: 'stretch',
    icon: MoveHorizontal,
    labelKey: 'settings.categories.icons.stretching',
  },
  {
    id: 'other',
    icon: CircleEllipsis,
    labelKey: 'settings.categories.icons.other',
  },
] as const;

const ICON_MAP: Record<string, typeof Dumbbell> = Object.fromEntries(
  AVAILABLE_ICONS.map(({ id, icon }) => [id, icon]),
);

export type ActivityIconId = (typeof AVAILABLE_ICONS)[number]['id'];

export const ACTIVITY_COLORS: { id: string; hex: string }[] = [
  { id: 'slate', hex: '#94a3b8' },
  { id: 'red', hex: '#f87171' },
  { id: 'orange', hex: '#fb923c' },
  { id: 'amber', hex: '#fbbf24' },
  { id: 'lime', hex: '#a3e635' },
  { id: 'green', hex: '#4ade80' },
  { id: 'teal', hex: '#2dd4bf' },
  { id: 'sky', hex: '#38bdf8' },
  { id: 'violet', hex: '#a78bfa' },
  { id: 'fuchsia', hex: '#e879f9' },
];

// Includes legacy color IDs for backward compatibility
export const ACTIVITY_COLOR_MAP: Record<string, string> = {
  ...Object.fromEntries(ACTIVITY_COLORS.map(({ id, hex }) => [id, hex])),
  indigo: '#818cf8',
  emerald: '#34d399',
  rose: '#fb7185',
  pink: '#f472b6',
  cyan: '#22d3ee',
  yellow: '#facc15',
  blue: '#60a5fa',
};

export const getIconComponent = (iconId: string) => {
  return ICON_MAP[iconId] ?? Dumbbell;
};

export const DEFAULT_CATEGORIES: IActivityCategory[] = [
  {
    id: 'run',
    icon: 'footprints',
    name: 'Run',
    color: 'green',
  },
  {
    id: 'workout',
    icon: 'dumbbell',
    name: 'Workout',
    color: 'orange',
  },
  {
    id: 'personal-training',
    icon: 'heart-pulse',
    name: 'Personal Training',
    color: 'sky',
  },
];

// Stored names of the default categories above stay in the database as-is;
// only the display name is localized, keyed by the stored value.
export const ACTIVITY_CATEGORY_LABEL_KEYS: Record<string, string> = {
  Run: 'settings.categories.defaults.run',
  Workout: 'settings.categories.defaults.workout',
  'Personal Training': 'settings.categories.defaults.personalTraining',
};

export const getActivityCategoryDisplayName = (
  name: string,
  t: TFunction,
): string => {
  const labelKey = ACTIVITY_CATEGORY_LABEL_KEYS[name];

  return labelKey ? t(labelKey) : name;
};
