import type { IPerson, IUserSettings } from '@lib/api';

export interface PersonFormValues {
  name: string;
  /** ISO yyyy-mm-dd, or '' when not set. */
  birthDate: string;
  height: string;
  sex: IUserSettings['sex'];
}

export interface PersonFormDialogProps {
  open: boolean;
  /** Person being edited; null/undefined = create a new person */
  person?: IPerson | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: PersonFormValues) => Promise<void>;
}

export interface DeletePersonDialogProps {
  person: IPerson | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (person: IPerson) => Promise<void>;
}
