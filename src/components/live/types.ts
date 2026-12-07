import type { IExercise } from '@lib/api';
import type { AddMode, ILiveSession } from '@lib/live/session';
import type { ReactNode } from 'react';

export type Sheet =
  | 'log'
  | 'list'
  | 'add'
  | 'menu'
  | 'discard'
  | 'unfinished'
  | null;
export type Mood = 'active' | 'rest' | 'done' | 'paused';

export interface SheetHeaderProps {
  title: string;
  sub?: string;
  onClose: () => void;
  closeLabel: string;
}

export interface OrbProps {
  onPress: () => void;
  children: ReactNode;
  label: string;
  size?: number;
}

export interface SideButtonProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface ExercisesSheetProps {
  open: boolean;
  onClose: () => void;
  session: ILiveSession;
  byId: Map<string, IExercise>;
  elapsed: string;
  act: (fn: (s: ILiveSession, at: number) => ILiveSession) => void;
  onGo: (index: number) => void;
  onEditSet: (index: number, setIndex: number) => void;
  onAdd: (groupId?: string) => void;
}

export interface AddSheetProps {
  open: boolean;
  onClose: () => void;
  exercises: IExercise[];
  recent: IExercise[];
  fromPlan: IExercise[];
  hasCurrent: boolean;
  targetGroupId: string | null;
  onPick: (exercise: IExercise, mode: AddMode, groupId?: string | null) => void;
}

export interface UnfinishedSheetProps {
  open: boolean;
  onClose: () => void;
  names: string[];
  onSkip: () => void;
  onRemove: () => void;
}

export interface MenuSheetProps {
  open: boolean;
  onClose: () => void;
  paused: boolean;
  elapsedMs: number;
  onPause: () => void;
  onAdd: () => void;
  onList: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  sound: boolean;
  vibrate: boolean | null;
  onSound: (v: boolean) => void;
  onVibrate: (v: boolean) => void;
  wakeNote: boolean;
}

export interface ConfirmSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirm: string;
  onConfirm: () => void;
  cancel: string;
}
