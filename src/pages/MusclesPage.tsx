import type { MuscleGroupId } from '../../shared/muscleGroups';
import type { ExerciseModality, MuscleMetric } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { ExerciseRefChip } from '@components/training/ExerciseRefChip';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { EN_DASH } from '@constants/display';
import { useExercises } from '@hooks/useExercises';
import { useMuscleBalance } from '@hooks/useMuscleBalance';
import {
  canUseWebGL,
  cssColor,
  heatColor,
  precacheMuscleModel,
  registerModelServiceWorker,
} from '@lib/muscleModel';
import { toDateKey } from '@lib/training';
import { cn } from '@lib/utils';
import { ArrowDownUp, PersonStanding } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  groupsForExercise,
  MUSCLE_GROUPS,
  PHYSIO_URL,
} from '../../shared/muscleGroups';

const MuscleCanvas = lazy(() => import('@components/muscles/MuscleCanvas'));

const todayKey = () => toDateKey(new Date());

const addDays = (key: string, amount: number): string => {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);

  return toDateKey(date);
};

const PRESETS = [7, 28, 90] as const;
const METRICS: MuscleMetric[] = ['sets', 'days', 'reps', 'volume'];
const MODALITIES: ExerciseModality[] = [
  'calisthenics',
  'gym',
  'mobility',
  'cardio',
];

const MusclesPage = () => {
  const { t, i18n } = useTranslation();
  const [days, setDays] = useState<number | 'custom'>(28);
  const [customFrom, setCustomFrom] = useState(addDays(todayKey(), -27));
  const [customTo, setCustomTo] = useState(todayKey());
  const [metric, setMetric] = useState<MuscleMetric>('sets');
  const [modalities, setModalities] = useState<string[]>([
    'calisthenics',
    'gym',
  ]);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [selected, setSelected] = useState<MuscleGroupId | null>(null);
  const [webgl] = useState(canUseWebGL);

  const to = days === 'custom' ? customTo : todayKey();
  const from = days === 'custom' ? customFrom : addDays(to, -(days - 1));

  const { data, loading } = useMuscleBalance(from, to, metric, modalities);
  const { exercises, byId, loading: libraryLoading } = useExercises();

  useEffect(() => {
    registerModelServiceWorker();
    void precacheMuscleModel();
  }, []);

  const values = useMemo(() => {
    const map: Record<string, number> = {};
    for (const group of data?.groups ?? []) {
      map[group.id] = group.value;
    }

    return map;
  }, [data]);

  const max = useMemo(() => Math.max(0, ...Object.values(values)), [values]);
  const nonzero = useMemo(
    () => (data?.groups ?? []).filter((g) => g.value > 0).map((g) => g.value),
    [data],
  );
  const leastCut =
    nonzero.length > 0
      ? [...nonzero].sort((a, b) => a - b)[
          Math.max(0, Math.floor(nonzero.length * 0.25) - 1)
        ]
      : 0;

  const selectedStat = data?.groups.find((g) => g.id === selected) ?? null;
  const libraryForGroup = useMemo(() => {
    if (!selected) {
      return [];
    }
    const inRange = new Map(
      (selectedStat?.exercises ?? []).map((item) => [item.id, item.sets]),
    );

    return exercises
      .filter((exercise) => {
        if (exercise.archived) {
          return false;
        }
        const groups = groupsForExercise(
          exercise.muscles,
          exercise.musclesPrimary,
        );

        return groups.has(selected);
      })
      .sort((a, b) => {
        const sa = inRange.get(a.id) ?? 0;
        const sb = inRange.get(b.id) ?? 0;
        if (sa !== sb) {
          return sb - sa;
        }
        if (a.modality === 'calisthenics' && b.modality !== 'calisthenics') {
          return -1;
        }
        if (b.modality === 'calisthenics' && a.modality !== 'calisthenics') {
          return 1;
        }

        return a.name.localeCompare(b.name);
      });
  }, [exercises, selected, selectedStat]);

  const toggleModality = (id: string) => {
    setModalities((prev) => {
      if (prev.includes(id)) {
        return prev.length === 1 ? prev : prev.filter((item) => item !== id);
      }

      return [...prev, id];
    });
  };

  const primary = cssColor('--primary', '#ff6b35');
  const muted = cssColor('--muted-foreground', '#6b645c');
  const format = (value: number) =>
    new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <PageContainer className={'gap-4 p-4 pb-10'}>
      <PageHeader
        description={t('muscles.description')}
        icon={<PersonStanding className={'size-7 text-primary'} />}
        title={t('muscles.title')}
      />

      <div className={'flex flex-col gap-2'}>
        <div className={'flex flex-wrap gap-1.5'}>
          {PRESETS.map((item) => (
            <Button
              key={item}
              onClick={() => setDays(item)}
              size={'sm'}
              variant={days === item ? 'default' : 'outline'}
            >
              {t('muscles.days', { count: item })}
            </Button>
          ))}
          <Button
            onClick={() => setDays('custom')}
            size={'sm'}
            variant={days === 'custom' ? 'default' : 'outline'}
          >
            {t('muscles.custom')}
          </Button>
        </div>
        {days === 'custom' && (
          <div className={'flex flex-wrap items-center gap-2 text-sm'}>
            <input
              className={'h-9 rounded-md border bg-background px-2'}
              max={customTo}
              onChange={(e) => setCustomFrom(e.target.value)}
              type={'date'}
              value={customFrom}
            />
            <span className={'text-muted-foreground'}>{EN_DASH}</span>
            <input
              className={'h-9 rounded-md border bg-background px-2'}
              min={customFrom}
              onChange={(e) => setCustomTo(e.target.value)}
              type={'date'}
              value={customTo}
            />
          </div>
        )}
        <div className={'flex flex-wrap gap-1.5'}>
          {METRICS.map((item) => (
            <Button
              key={item}
              onClick={() => setMetric(item)}
              size={'sm'}
              variant={metric === item ? 'secondary' : 'ghost'}
            >
              {t(`muscles.metric.${item}`)}
            </Button>
          ))}
        </div>
        <div className={'flex flex-wrap gap-1.5'}>
          {MODALITIES.map((item) => (
            <Button
              key={item}
              onClick={() => toggleModality(item)}
              size={'sm'}
              variant={modalities.includes(item) ? 'secondary' : 'ghost'}
            >
              {t(`training.modality.${item}`)}
            </Button>
          ))}
        </div>
      </div>

      <section
        className={
          'relative overflow-hidden rounded-2xl border bg-gradient-to-b from-background to-muted/40'
        }
      >
        <div className={'absolute right-3 top-3 z-10 flex gap-1.5'}>
          <Button
            size={'sm'}
            type={'button'}
            variant={'secondary'}
            onClick={() =>
              setFacing((side) => (side === 'front' ? 'back' : 'front'))
            }
          >
            <ArrowDownUp className={'size-4'} />
            {t(facing === 'front' ? 'muscles.front' : 'muscles.back')}
          </Button>
        </div>
        <div className={'h-[min(72vh,38rem)] w-full sm:h-[36rem]'}>
          {webgl ? (
            <Suspense
              fallback={
                <div
                  className={
                    'flex h-full items-center justify-center text-sm text-muted-foreground'
                  }
                >
                  {t('muscles.loadingModel')}
                </div>
              }
            >
              <MuscleCanvas
                facing={facing}
                onSelect={setSelected}
                selected={selected}
                values={values}
              />
            </Suspense>
          ) : (
            <div
              className={
                'flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground'
              }
            >
              <p>{t('muscles.noWebgl')}</p>
            </div>
          )}
        </div>
        <p
          className={'px-4 pb-3 text-[11px] leading-snug text-muted-foreground'}
        >
          {t('muscles.credit')}
        </p>
      </section>

      {selected && (
        <section className={'rounded-2xl border bg-card p-4 shadow-sm'}>
          <div className={'flex items-start justify-between gap-3'}>
            <div>
              <h2 className={'text-lg font-semibold'}>
                {t(`muscles.groups.${selected}`)}
              </h2>
              <p className={'text-sm text-muted-foreground'}>
                {selectedStat
                  ? t('muscles.selectedStats', {
                      value: format(selectedStat.value),
                      perWeek: format(selectedStat.perWeek),
                      days: selectedStat.days,
                    })
                  : t('muscles.noData')}
              </p>
            </div>
            <Button
              onClick={() => setSelected(null)}
              size={'sm'}
              variant={'ghost'}
            >
              {t('common.cancel')}
            </Button>
          </div>
          <a
            href={PHYSIO_URL[selected]}
            rel={'noreferrer'}
            target={'_blank'}
            className={
              'mt-2 inline-block text-xs text-steel underline-offset-2 hover:underline'
            }
          >
            {t('muscles.physiopedia')}
          </a>
          <div className={'mt-3 flex flex-wrap gap-2'}>
            {libraryLoading && (
              <p className={'text-sm text-muted-foreground'}>
                {t('common.loading')}
              </p>
            )}
            {libraryForGroup.slice(0, 40).map((exercise) => (
              <ExerciseRefChip
                byId={byId}
                exercise={exercise}
                key={exercise.id}
              />
            ))}
            {libraryForGroup.length === 0 && !libraryLoading && (
              <p className={'text-sm text-muted-foreground'}>
                {t('muscles.noExercises')}
              </p>
            )}
          </div>
        </section>
      )}

      <section className={'rounded-2xl border bg-card p-4'}>
        <div className={'mb-3 flex items-baseline justify-between gap-2'}>
          <h2 className={'text-sm font-semibold'}>{t('muscles.legend')}</h2>
          <p className={'text-xs text-muted-foreground'}>
            {loading
              ? t('common.loading')
              : t('muscles.totals', {
                  sets: format(data?.totals.sets ?? 0),
                  workouts: data?.totals.workouts ?? 0,
                })}
          </p>
        </div>
        <ul className={'divide-y'}>
          {[
            ...(data?.groups ??
              MUSCLE_GROUPS.map((g) => ({
                id: g.id,
                value: 0,
                perWeek: 0,
                share: 0,
                sets: 0,
                days: 0,
                exercises: [],
              }))),
          ]
            .sort((a, b) => b.value - a.value)
            .map((group) => {
              const least =
                group.value > 0 && group.value <= leastCut && max > 0;
              const ratio = max > 0 ? group.value / max : 0;

              return (
                <li key={group.id}>
                  <button
                    onClick={() => setSelected(group.id as MuscleGroupId)}
                    type={'button'}
                    className={cn(
                      'flex w-full items-center gap-3 py-2 text-left text-sm',
                      selected === group.id && 'font-semibold',
                    )}
                  >
                    <span
                      className={'size-3 shrink-0 rounded-full border'}
                      style={{
                        background: heatColor(ratio, primary, muted),
                        borderStyle: group.value === 0 ? 'dashed' : 'solid',
                      }}
                    />
                    <span className={'min-w-0 flex-1 truncate'}>
                      {t(`muscles.groups.${group.id}`)}
                    </span>
                    {least && (
                      <span className={'text-[11px] font-medium text-steel'}>
                        {t('muscles.least')}
                      </span>
                    )}
                    <span className={'tabular-nums text-muted-foreground'}>
                      {format(group.value)}
                      <span className={'ml-1 text-[11px]'}>
                        {t('muscles.perWeekShort', {
                          value: format(group.perWeek),
                        })}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
        {(data?.other.length ?? 0) > 0 && (
          <div className={'mt-4 border-t pt-3'}>
            <h3 className={'mb-1 text-xs font-medium text-muted-foreground'}>
              {t('muscles.other')}
            </h3>
            <ul className={'space-y-1 text-sm'}>
              {data!.other.map((item) => (
                <li className={'flex justify-between gap-3'} key={item.muscle}>
                  <span>{item.muscle}</span>
                  <span className={'tabular-nums text-muted-foreground'}>
                    {format(item.sets)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </PageContainer>
  );
};

export { MusclesPage };
