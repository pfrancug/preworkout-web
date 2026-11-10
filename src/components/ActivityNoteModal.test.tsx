import type { ActivityNoteModalProps } from './types';
import type { ICalendarEntry } from '@firebase-config/database';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ActivityNoteModal } from './ActivityNoteModal';

vi.mock('./ui/dialog', () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => (
    <div data-testid={'dialog'}>{children}</div>
  ),
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
}));

const categories = [
  { id: 'yoga', icon: 'stretching', name: 'Yoga', color: 'green' },
  { id: 'run', icon: 'footprints', name: 'Running', color: 'red' },
];

const makeEntry = (
  overrides: Partial<ICalendarEntry> = {},
): ICalendarEntry => ({
  id: 'e1',
  type: 'activity',
  activityId: 'yoga',
  time: null,
  ...overrides,
});

const noop = vi.fn();
const asyncNoop = vi.fn().mockResolvedValue(undefined);

const baseProps: ActivityNoteModalProps = {
  modalView: { view: 'day', date: '2025-03-15' },
  categories,
  entries: [],
  recentActivityIds: [],
  note: '',
  onNavigate: noop,
  onClose: noop,
  onNoteChange: noop,
  onAddEntry: asyncNoop,
  onDeleteEntry: asyncNoop,
  onUpdateEntryNote: noop,
  onUpdateEntryTime: noop,
  onSaveNewCategory: asyncNoop,
};

describe('ActivityNoteModal', () => {
  describe('view routing', () => {
    it('renders DayView for day view', () => {
      render(<ActivityNoteModal {...baseProps} />);

      expect(screen.getByText('Nothing logged yet')).toBeInTheDocument();
    });

    it('renders DayView with entries', () => {
      const entries = [makeEntry({ id: 'e1', activityId: 'yoga' })];
      render(<ActivityNoteModal {...baseProps} entries={entries} />);

      expect(screen.getByText('Yoga')).toBeInTheDocument();
    });

    it('renders EventView when navigated to an existing entry', () => {
      const entries = [makeEntry({ id: 'e1', activityId: 'yoga' })];
      render(
        <ActivityNoteModal
          {...baseProps}
          entries={entries}
          modalView={{ view: 'event', date: '2025-03-15', entryId: 'e1' }}
        />,
      );

      // EventView shows the entry name as a heading
      expect(screen.getByRole('heading', { name: 'Yoga' })).toBeInTheDocument();
      // DayView should NOT be rendered
      expect(screen.queryByText('Nothing logged yet')).not.toBeInTheDocument();
    });

    it('falls back to DayView when entry ID does not match', () => {
      render(
        <ActivityNoteModal
          {...baseProps}
          entries={[]}
          modalView={{
            view: 'event',
            date: '2025-03-15',
            entryId: 'nonexistent',
          }}
        />,
      );

      expect(screen.getByText('Nothing logged yet')).toBeInTheDocument();
    });

    it('renders NoteView for note view', () => {
      render(
        <ActivityNoteModal
          {...baseProps}
          modalView={{ view: 'note', date: '2025-03-15' }}
          note={'Some day note'}
        />,
      );

      expect(screen.queryByText('Nothing logged yet')).not.toBeInTheDocument();
      expect(screen.getByDisplayValue('Some day note')).toBeInTheDocument();
    });
  });

  describe('entry event callbacks', () => {
    it('calls onDeleteEntry and navigates back on delete', async () => {
      const user = userEvent.setup();
      const onDeleteEntry = vi.fn().mockResolvedValue(undefined);
      const onNavigate = vi.fn();
      const entries = [makeEntry({ id: 'e1' })];

      render(
        <ActivityNoteModal
          {...baseProps}
          entries={entries}
          onDeleteEntry={onDeleteEntry}
          onNavigate={onNavigate}
          modalView={{
            view: 'event',
            date: '2025-03-15',
            entryId: 'e1',
          }}
        />,
      );

      await user.click(screen.getByRole('button', { name: /delete/i }));

      expect(onDeleteEntry).toHaveBeenCalledWith('e1', '2025-03-15');
      expect(onNavigate).toHaveBeenCalledWith({
        view: 'day',
        date: '2025-03-15',
      });
    });
  });
});
