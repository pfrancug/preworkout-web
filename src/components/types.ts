import type { ModalView } from './calendar/types';
import type { IRow } from '@app-types/types';
import type { ActivityIconId } from '@constants/activities';
import type {
  IActivityCategory,
  ICalendarEntry,
  IProposedTrainingPlan,
} from '@lib/api';
import type { ReactNode } from 'react';

export interface ActivityNoteModalProps {
  modalView: ModalView;
  categories: IActivityCategory[];
  pickableCategories?: IActivityCategory[];
  entries: ICalendarEntry[];
  recentActivityIds: string[];
  note: string;
  readOnly?: boolean;
  onNavigate: (next: ModalView) => void;
  onClose: () => void;
  onNoteChange: (value: string) => void;
  onAddEntry: (entry: Omit<ICalendarEntry, 'id'>) => Promise<void>;
  onDeleteEntry: (entryId: string, date: string) => Promise<void>;
  onUpdateEntryNote: (entryId: string, date: string, note: string) => void;
  onUpdateEntryTime: (
    entryId: string,
    date: string,
    time: string | null,
    timeEnd?: string | null,
  ) => void;
  onSaveNewCategory: (category: IActivityCategory) => Promise<void>;
}

export interface ChatProps {
  dataset: IRow[] | null;
  variant?: 'drawer' | 'page';
}

export interface Message {
  attachedDataset?: IRow[];
  parts: { text: string }[];
  role: string;
  /** Provider / model that wrote an assistant message */
  provider?: string;
  model?: string;
  proposedPlan?: IProposedTrainingPlan;
  /** Stream dropped or the model failed; shown with a retry action. */
  error?: string;
  /** True when some text arrived but the stream ended before [DONE]. */
  incomplete?: boolean;
}

export interface FullCalendarViewProps {
  /** Override whose data to display (defaults to current user) */
  userId?: string;
  /** When true, disable all editing (activity toggles, notes, adding entries) */
  readOnly?: boolean;
}

export interface IconColorPickerProps {
  icon: ActivityIconId;
  color: string;
  onIconChange: (icon: ActivityIconId) => void;
  onColorChange: (color: string) => void;
}

export interface RightPanelContextProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  toggle: () => void;
}

export interface AuthShellProps {
  children: ReactNode;
  className?: string;
}
