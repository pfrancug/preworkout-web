import type { ActivityNoteModalProps } from './types';

import { AddView } from './calendar/AddView';
import { DayView } from './calendar/DayView';
import { EventView } from './calendar/EventView';
import { NoteView } from './calendar/NoteView';
import { Dialog, DialogContent } from './ui/dialog';

export type { ModalView, TimePreset } from './calendar/types';

export const ActivityNoteModal = ({
  modalView,
  categories,
  pickableCategories,
  entries,
  recentActivityIds,
  note,
  readOnly = false,
  onNavigate,
  onClose,
  onNoteChange,
  onAddEntry,
  onDeleteEntry,
  onUpdateEntryNote,
  onUpdateEntryTime,
  onSaveNewCategory,
}: ActivityNoteModalProps) => {
  const date = modalView.date;

  const currentEntry =
    modalView.view === 'event'
      ? entries.find((e) => e.id === modalView.entryId)
      : undefined;

  const showDayView =
    modalView.view === 'day' || (modalView.view === 'event' && !currentEntry);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        className={
          'flex max-h-[90dvh] flex-col gap-5 overflow-y-auto sm:max-w-md'
        }
      >
        {showDayView && (
          <DayView
            categories={categories}
            date={date}
            entries={entries}
            note={note}
            onNavigateToNote={() => onNavigate({ view: 'note', date })}
            readOnly={readOnly}
            onNavigateToAdd={() =>
              onNavigate({
                view: 'add',
                date,
                timePreset:
                  modalView.view === 'day'
                    ? (modalView.timePreset ?? null)
                    : null,
              })
            }
            onNavigateToEvent={(entryId) =>
              onNavigate({ view: 'event', date, entryId })
            }
          />
        )}

        {modalView.view === 'note' && (
          <NoteView
            note={note}
            onBack={() => onNavigate({ view: 'day', date })}
            onNoteChange={readOnly ? () => {} : onNoteChange}
          />
        )}

        {modalView.view === 'event' &&
          currentEntry &&
          (() => {
            const canEdit = !readOnly;

            return (
              <EventView
                categories={categories}
                date={date}
                entry={currentEntry}
                key={currentEntry.id}
                onBack={() => onNavigate({ view: 'day', date })}
                onDelete={
                  canEdit
                    ? () => {
                        onDeleteEntry(currentEntry.id, date);
                        onNavigate({ view: 'day', date });
                      }
                    : () => {}
                }
                onUpdateNote={
                  canEdit
                    ? (noteValue) =>
                        onUpdateEntryNote(currentEntry.id, date, noteValue)
                    : () => {}
                }
                onUpdateTime={
                  canEdit
                    ? (time, timeEnd) =>
                        onUpdateEntryTime(currentEntry.id, date, time, timeEnd)
                    : () => {}
                }
              />
            );
          })()}

        {!readOnly && modalView.view === 'add' && (
          <AddView
            categories={pickableCategories ?? categories}
            date={date}
            onAddEntry={onAddEntry}
            onBack={() => onNavigate({ view: 'day', date })}
            onSaveNewCategory={onSaveNewCategory}
            recentActivityIds={recentActivityIds}
            timePreset={modalView.timePreset}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
