import type { IRow } from '@app-types/types';
import type {
  IActivityCategory,
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
} from '@lib/api';

import { ActivityIcon } from '@components/ActivityIcon';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Switch } from '@components/ui/switch';
import { Textarea } from '@components/ui/textarea';
import {
  ACTIVITY_COLOR_MAP,
  DEFAULT_CATEGORIES,
  getActivityCategoryDisplayName,
} from '@constants/activities';
import { EM_DASH } from '@constants/display';
import { useActivePerson } from '@contexts/useActivePerson';
import { useDataSet } from '@contexts/useDataSet';
import {
  createCalendarEntry,
  deleteCalendarEntry,
  saveCalendarNote,
  subscribeToActivityCategories,
  subscribeToCalendarEntries,
  subscribeToCalendarNotes,
} from '@lib/api';
import { isQueuedSave } from '@lib/outbox/outbox';
import { Plus, Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const todayNoteKey = (personId: string, date: string) =>
  `preworkout:draft:${personId}:calendar-note:${date}`;

const readTodayNoteDraft = (personId: string, date: string): string | null => {
  try {
    return localStorage.getItem(todayNoteKey(personId, date));
  } catch {
    return null;
  }
};

const writeTodayNoteDraft = (personId: string, date: string, value: string) => {
  try {
    localStorage.setItem(todayNoteKey(personId, date), value);
  } catch {
    // quota / private mode
  }
};

const clearTodayNoteDraft = (personId: string, date: string) => {
  try {
    localStorage.removeItem(todayNoteKey(personId, date));
  } catch {
    // storage unavailable
  }
};

const formatDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const TodayPanel = () => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const navigate = useNavigate();
  const { dataSet, setDataSet, dirty, saving, save } = useDataSet();

  const today = useMemo(() => new Date(), []);
  const todayKey = formatDateKey(today);

  const todayLabel = today.toLocaleDateString(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  // Calendar data (activities & notes)
  const [calendarEntries, setCalendarEntries] =
    useState<ICalendarEntries | null>(null);
  const [calendarNotes, setCalendarNotes] = useState<ICalendarNotes | null>(
    null,
  );
  const [categories, setCategories] = useState<IActivityCategory[]>([]);

  useEffect(() => {
    const unsubEntries = subscribeToCalendarEntries(
      activePersonId,
      setCalendarEntries,
    );
    const unsubNotes = subscribeToCalendarNotes(
      activePersonId,
      setCalendarNotes,
    );
    const unsubCategories = subscribeToActivityCategories(
      activePersonId,
      setCategories,
      DEFAULT_CATEGORIES,
    );

    return () => {
      unsubEntries();
      unsubNotes();
      unsubCategories();
    };
  }, [activePersonId]);

  const todayEntries: ICalendarEntry[] = calendarEntries?.[todayKey]
    ? Object.values(calendarEntries[todayKey])
    : [];
  const activityEntries = todayEntries.filter(
    (e) => e.type === 'activity' && e.activityId && e.time == null,
  );
  const serverNote = calendarNotes?.[todayKey] ?? '';
  const [note, setNote] = useState('');
  const [noteDirty, setNoteDirty] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    const draft = readTodayNoteDraft(activePersonId, todayKey);
    if (draft !== null) {
      setNote(draft);
      setNoteDirty(draft !== serverNote);
    } else {
      setNote(serverNote);
      setNoteDirty(false);
    }
  }, [activePersonId, todayKey, serverNote]);

  const toggleActivity = useCallback(
    async (activityId: string) => {
      const existing = activityEntries.find((e) => e.activityId === activityId);

      try {
        if (existing) {
          await deleteCalendarEntry(activePersonId, todayKey, existing.id);
        } else {
          await createCalendarEntry(activePersonId, todayKey, {
            type: 'activity',
            activityId,
            time: null,
          });
        }
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [activePersonId, activityEntries, todayKey, t],
  );

  const handleNoteChange = useCallback(
    (value: string) => {
      setNote(value);
      writeTodayNoteDraft(activePersonId, todayKey, value);
      setNoteDirty(value !== serverNote);
    },
    [activePersonId, todayKey, serverNote],
  );

  const saveNote = useCallback(async () => {
    setNoteSaving(true);
    try {
      await saveCalendarNote(activePersonId, todayKey, note);
      clearTodayNoteDraft(activePersonId, todayKey);
      setNoteDirty(false);
    } catch (error) {
      if (isQueuedSave(error)) {
        clearTodayNoteDraft(activePersonId, todayKey);
        setNoteDirty(false);
      } else {
        toast.error(t('common.saveError'));
      }
    } finally {
      setNoteSaving(false);
    }
  }, [activePersonId, todayKey, note, t]);

  // Diary data for today
  const todayRow = useMemo(() => {
    if (!dataSet) {
      return null;
    }

    return dataSet.find((row) => {
      const rowKey = formatDateKey(row.date);

      return rowKey === todayKey;
    });
  }, [dataSet, todayKey]);

  const updateTodayField = useCallback(
    (field: keyof IRow, value: number | null | boolean) => {
      setDataSet((prev) => {
        if (!prev) {
          return prev;
        }

        const idx = prev.findIndex(
          (row) => formatDateKey(row.date) === todayKey,
        );

        if (idx === -1) {
          return prev;
        }

        const updated = [...prev];
        updated[idx] = { ...updated[idx], [field]: value };

        return updated;
      });
    },
    [setDataSet, todayKey],
  );

  const handleNumericChange = (field: keyof IRow, raw: string) => {
    if (raw === '') {
      updateTodayField(field, null);

      return;
    }
    const num = parseFloat(raw);
    if (!isNaN(num)) {
      updateTodayField(field, num);
    }
  };

  const macroFields = [
    {
      key: 'weight' as const,
      labelKey: 'today.weight',
      unit: 'kg',
      step: '0.1',
    },
    {
      key: 'kcal' as const,
      labelKey: 'today.calories',
      unit: 'kcal',
      step: '1',
    },
    {
      key: 'protein' as const,
      labelKey: 'today.protein',
      unit: 'g',
      step: '1',
    },
    { key: 'fat' as const, labelKey: 'today.fat', unit: 'g', step: '1' },
    { key: 'carbs' as const, labelKey: 'today.carbs', unit: 'g', step: '1' },
  ];

  return (
    <div
      className={
        'space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-6'
      }
    >
      {/* Header */}
      <div className={'flex items-start justify-between'}>
        <div>
          <h2 className={'text-lg font-semibold'}>{t('today.title')}</h2>

          <p className={'text-sm capitalize text-muted-foreground'}>
            {todayLabel}
          </p>
        </div>

        <div className={'flex items-center gap-2'}>
          {dirty && (
            <Button disabled={saving} onClick={() => void save()} size={'sm'}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          )}
          <Label
            className={'text-xs text-muted-foreground'}
            htmlFor={'today-completed'}
          >
            {t('table.completed')}
          </Label>

          <Switch
            checked={todayRow?.completed ?? false}
            id={'today-completed'}
            size={'sm'}
            onCheckedChange={(checked) =>
              updateTodayField('completed', checked)
            }
          />
        </div>
      </div>

      {/* Macro inputs */}
      <div className={'grid grid-cols-2 gap-3 lg:grid-cols-5'}>
        {macroFields.map(({ key, labelKey, unit, step }) => (
          <div className={'space-y-1'} key={key}>
            <Label className={'text-xs text-muted-foreground'}>
              {t(labelKey)}{' '}
              <span className={'text-muted-foreground/60'}>{unit}</span>
            </Label>

            <Input
              className={'h-9'}
              min={0}
              onChange={(e) => handleNumericChange(key, e.target.value)}
              placeholder={EM_DASH}
              step={step}
              type={'number'}
              value={todayRow?.[key] ?? ''}
            />
          </div>
        ))}
      </div>

      {/* Activities */}
      <div className={'space-y-2'}>
        <span className={'text-xs font-medium text-muted-foreground'}>
          {t('today.activities')}
        </span>

        <div className={'flex flex-wrap items-center gap-1.5'}>
          {activityEntries.length === 0 && (
            <span
              className={
                'flex h-8 items-center rounded-md border border-dashed border-border px-2.5 text-xs text-muted-foreground'
              }
            >
              {t('today.noActivities')}
            </span>
          )}

          {activityEntries.map((entry) => {
            const category = categories.find((c) => c.id === entry.activityId);

            if (!category) {
              return null;
            }

            return (
              <button
                key={entry.id}
                onClick={() => toggleActivity(entry.activityId!)}
                title={getActivityCategoryDisplayName(category.name, t)}
                type={'button'}
                className={
                  'flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors hover:opacity-80'
                }
                style={{
                  backgroundColor: `${ACTIVITY_COLOR_MAP[category.color] ?? '#888'}26`,
                  color: ACTIVITY_COLOR_MAP[category.color],
                }}
              >
                <ActivityIcon className={'h-4 w-4'} iconId={category.icon} />

                <span>{getActivityCategoryDisplayName(category.name, t)}</span>

                <X className={'ml-0.5 h-3 w-3 opacity-60'} />
              </button>
            );
          })}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type={'button'}
                className={
                  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-dashed border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
                }
              >
                <Plus className={'h-3.5 w-3.5'} />
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align={'start'} sideOffset={4}>
              {categories
                .filter(
                  (c) => !activityEntries.some((e) => e.activityId === c.id),
                )
                .map((category) => (
                  <DropdownMenuItem
                    key={category.id}
                    onClick={() => toggleActivity(category.id)}
                  >
                    <ActivityIcon
                      className={'h-4 w-4'}
                      iconId={category.icon}
                      style={{
                        color: ACTIVITY_COLOR_MAP[category.color],
                      }}
                    />

                    <span>
                      {getActivityCategoryDisplayName(category.name, t)}
                    </span>
                  </DropdownMenuItem>
                ))}

              {categories.filter(
                (c) => !activityEntries.some((e) => e.activityId === c.id),
              ).length > 0 && <DropdownMenuSeparator />}

              <DropdownMenuItem
                onClick={() => navigate('/settings/categories')}
              >
                <Settings2 className={'h-4 w-4'} />

                <span>{t('calendar.manageActivities')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Note */}
      <div className={'space-y-1'}>
        <div className={'flex items-center justify-between gap-2'}>
          <Label className={'text-xs text-muted-foreground'}>
            {t('calendar.note')}
          </Label>
          {noteDirty && (
            <Button
              disabled={noteSaving}
              onClick={() => void saveNote()}
              size={'sm'}
              variant={'secondary'}
            >
              {noteSaving ? t('common.saving') : t('common.save')}
            </Button>
          )}
        </div>

        <Textarea
          className={'min-h-[60px] resize-none text-sm'}
          onChange={(e) => handleNoteChange(e.target.value)}
          placeholder={t('calendar.notePlaceholder')}
          value={note}
        />
      </div>
    </div>
  );
};
