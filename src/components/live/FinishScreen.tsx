import type { IExercise } from '@lib/api';
import type { ILiveSession } from '@lib/live/session';
import type { ReactNode } from 'react';

import { MIDDLE_DOT } from '@constants/display';
import { elapsedMs } from '@lib/live/session';
import { cn } from '@lib/utils';
import {
  ChevronLeft,
  Clock3,
  Dumbbell,
  Layers,
  Loader2,
  Repeat,
  Timer,
  Trophy,
  Weight,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatClock, formatElapsed } from './format';
import { exerciseName, setText } from './names';
import { LvCta, LvIconButton } from './ui';

interface FinishScreenProps {
  session: ILiveSession;
  byId: Map<string, IExercise>;
  now: number;
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
  onChange: (
    values: Partial<Pick<ILiveSession, 'title' | 'notes' | 'rpe'>>,
  ) => void;
}

interface Highlight {
  icon: ReactNode;
  label: string;
  value: string;
  name: string;
}

const Stat = ({
  icon,
  value,
  label,
  tint,
  delay,
}: {
  icon: ReactNode;
  value: string;
  label: string;
  tint: string;
  delay: number;
}) => (
  <div
    style={{ animationDelay: `${delay}ms` }}
    className={
      'lv-glass lv-screen-in relative overflow-hidden rounded-[26px] p-4'
    }
  >
    <span
      aria-hidden
      className={'absolute -top-8 -right-8 size-24 rounded-full blur-2xl'}
      style={{ background: tint, opacity: 0.35 }}
    />
    <span
      className={'grid size-9 place-items-center rounded-full'}
      style={{
        background: `color-mix(in srgb, ${tint} 22%, transparent)`,
        color: tint,
      }}
    >
      {icon}
    </span>
    <p className={'lv-num mt-3 text-[34px] leading-none font-extrabold'}>
      {value}
    </p>
    <p className={'lv-caps mt-1.5'}>{label}</p>
  </div>
);

/** Summary cards after "Finish": time, sets, volume, best of the session. */
export const FinishScreen = ({
  session,
  byId,
  now,
  saving,
  onBack,
  onSave,
  onChange,
}: FinishScreenProps) => {
  const { t } = useTranslation();
  const su = {
    reps: t('training.live.u.repsShort'),
    kg: t('training.units.kg'),
    s: t('training.units.seconds'),
    m: t('training.units.m'),
  };
  const done = session.exercises.filter((e) => e.item.sets.length > 0);
  const all = done.flatMap((e) => e.item.sets.map((set) => ({ e, set })));
  const work = all.filter((x) => !x.set.isWarmup);
  const volume = work.reduce(
    (n, x) => n + (x.set.reps ?? 0) * (x.set.weightKg ?? 0),
    0,
  );
  const reps = work.reduce((n, x) => n + (x.set.reps ?? 0), 0);
  const hold = work.reduce((n, x) => n + (x.set.holdSeconds ?? 0), 0);

  const best = (score: (x: (typeof work)[number]) => number) =>
    work.reduce<(typeof work)[number] | null>(
      (top, x) => (score(x) > 0 && (!top || score(x) > score(top)) ? x : top),
      null,
    );
  const heaviest = best((x) => x.set.weightKg ?? 0);
  const mostReps = best((x) => x.set.reps ?? 0);
  const longest = best((x) => x.set.holdSeconds ?? 0);
  const highlights: Highlight[] = [];
  if (heaviest) {
    highlights.push({
      icon: <Weight className={'size-4'} />,
      label: t('training.live.hlHeaviest'),
      value: setText(heaviest.set, su),
      name: exerciseName(heaviest.e, byId),
    });
  }
  if (mostReps && mostReps !== heaviest) {
    highlights.push({
      icon: <Repeat className={'size-4'} />,
      label: t('training.live.hlMostReps'),
      value: setText(mostReps.set, su),
      name: exerciseName(mostReps.e, byId),
    });
  }
  if (longest) {
    highlights.push({
      icon: <Timer className={'size-4'} />,
      label: t('training.live.hlLongest'),
      value: formatClock(longest.set.holdSeconds ?? 0),
      name: exerciseName(longest.e, byId),
    });
  }

  const dateText = new Date(`${session.date}T12:00:00`).toLocaleDateString(
    undefined,
    { weekday: 'long', day: 'numeric', month: 'long' },
  );

  return (
    <div className={'flex h-full min-h-0 flex-col'}>
      <div
        className={
          'flex shrink-0 items-center justify-between px-4 pt-[max(env(safe-area-inset-top),10px)] pb-1'
        }
      >
        <LvIconButton
          aria-label={t('training.live.keepGoing')}
          onClick={onBack}
        >
          <ChevronLeft className={'size-5'} />
        </LvIconButton>
        <span className={'lv-caps'}>{dateText}</span>
        <span className={'size-11'} />
      </div>

      <div className={'lv-scroll min-h-0 flex-1'}>
        <div className={'mx-auto w-full max-w-md px-5 pt-4 pb-6'}>
          <div className={'lv-screen-in text-center'}>
            <span
              className={
                'lv-pop mx-auto grid size-20 place-items-center rounded-full bg-gradient-to-br from-[#bbf7d0] via-[var(--lv-lime)] to-[#0ea5e9] text-black shadow-[0_0_60px_-6px_var(--lv-lime)]'
              }
            >
              <Trophy className={'size-9'} strokeWidth={2.2} />
            </span>
            <h1
              className={
                'mt-5 text-[34px] leading-tight font-extrabold tracking-tight'
              }
            >
              {work.length > 0
                ? t('training.live.finishHeadline')
                : t('training.live.finishEmptyHeadline')}
            </h1>
            <input
              aria-label={t('training.fields.title')}
              maxLength={120}
              onChange={(e) => onChange({ title: e.target.value })}
              placeholder={t('training.live.titlePlaceholder')}
              value={session.title}
              className={
                'mt-1 w-full bg-transparent text-center text-[17px] text-[var(--lv-muted)] outline-none placeholder:text-white/30 focus:text-white'
              }
            />
          </div>

          <div className={'mt-6 grid grid-cols-2 gap-3'}>
            <Stat
              delay={60}
              icon={<Clock3 className={'size-4'} />}
              label={t('training.live.statTime')}
              tint={'#ffb340'}
              value={formatElapsed(elapsedMs(session, now))}
            />
            <Stat
              delay={120}
              icon={<Layers className={'size-4'} />}
              label={t('training.live.statSets')}
              tint={'#ff2d6f'}
              value={String(work.length)}
            />
            <Stat
              delay={180}
              tint={'#5ac8fa'}
              value={volume > 0 ? `${Math.round(volume)}` : String(reps)}
              icon={
                volume > 0 ? (
                  <Dumbbell className={'size-4'} />
                ) : (
                  <Repeat className={'size-4'} />
                )
              }
              label={
                volume > 0
                  ? t('training.live.statVolume')
                  : t('training.live.statReps')
              }
            />
            <Stat
              delay={240}
              tint={'#8b5cf6'}
              value={hold > 0 ? formatClock(hold) : String(done.length)}
              icon={
                hold > 0 ? (
                  <Timer className={'size-4'} />
                ) : (
                  <Zap className={'size-4'} />
                )
              }
              label={
                hold > 0
                  ? t('training.live.statHold')
                  : t('training.live.statExercises')
              }
            />
          </div>

          {highlights.length > 0 && (
            <div
              className={'lv-glass lv-screen-in mt-3 rounded-[26px] p-4'}
              style={{ animationDelay: '300ms' }}
            >
              <p className={'lv-caps'}>{t('training.live.highlights')}</p>
              <div className={'mt-2 divide-y divide-white/6'}>
                {highlights.map((h) => (
                  <div
                    className={'flex items-center gap-3 py-2.5'}
                    key={h.label}
                  >
                    <span
                      className={
                        'grid size-9 shrink-0 place-items-center rounded-full bg-[var(--lv-gold)]/15 text-[var(--lv-gold)]'
                      }
                    >
                      {h.icon}
                    </span>
                    <span className={'min-w-0 flex-1'}>
                      <span
                        className={'block text-[13px] text-[var(--lv-muted)]'}
                      >
                        {h.label}
                      </span>
                      <span
                        className={'block truncate text-[15px] font-semibold'}
                      >
                        {h.name}
                      </span>
                    </span>
                    <span className={'lv-num text-[20px] font-bold'}>
                      {h.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {done.length > 0 && (
            <div
              className={'lv-glass lv-screen-in mt-3 rounded-[26px] p-4'}
              style={{ animationDelay: '360ms' }}
            >
              <p className={'lv-caps'}>{t('training.live.exercisesDone')}</p>
              <div className={'mt-2 space-y-2.5'}>
                {done.map((e) => (
                  <div className={'flex items-baseline gap-3'} key={e.item.id}>
                    <span
                      className={
                        'min-w-0 flex-1 truncate text-[15px] font-medium'
                      }
                    >
                      {exerciseName(e, byId)}
                    </span>
                    <span
                      className={
                        'lv-num shrink-0 text-[14px] text-[var(--lv-muted)]'
                      }
                    >
                      {e.item.sets
                        .map((x) => setText(x, su))
                        .join(` ${MIDDLE_DOT} `)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div
            className={'lv-glass lv-screen-in mt-3 rounded-[26px] p-4'}
            style={{ animationDelay: '420ms' }}
          >
            <p className={'lv-caps'}>{t('training.live.howWasIt')}</p>
            <div className={'mt-3 grid grid-cols-10 gap-1'}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  aria-label={`RPE ${n}`}
                  aria-pressed={session.rpe === n}
                  key={n}
                  type={'button'}
                  className={cn(
                    'lv-press lv-num grid aspect-square place-items-center rounded-full text-[14px] font-bold',
                    session.rpe === n
                      ? 'lv-cta'
                      : session.rpe !== null && n < session.rpe
                        ? 'bg-[var(--lv-ember)]/25'
                        : 'bg-white/8 text-white/70',
                  )}
                  onClick={() =>
                    onChange({ rpe: session.rpe === n ? null : n })
                  }
                >
                  {n}
                </button>
              ))}
            </div>
            <p className={'mt-2 text-[12px] text-[var(--lv-faint)]'}>
              {t('training.live.sessionRpeHint')}
            </p>
            <textarea
              maxLength={4000}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder={t('training.live.notesPlaceholder')}
              value={session.notes}
              className={
                'mt-3 min-h-20 w-full resize-none rounded-2xl bg-white/6 px-4 py-3 text-[15px] text-white outline-none placeholder:text-white/30'
              }
            />
          </div>
        </div>
      </div>

      <div
        className={
          'relative shrink-0 bg-gradient-to-t from-[var(--lv-bg)] via-[var(--lv-bg)]/90 to-transparent px-5 pt-6 pb-[max(env(safe-area-inset-bottom),16px)] -mt-6'
        }
      >
        <div className={'mx-auto max-w-md'}>
          <LvCta disabled={saving || all.length === 0} onClick={onSave}>
            {saving && <Loader2 className={'size-5 animate-spin'} />}
            {all.length === 0
              ? t('training.live.noSetsYet')
              : t('training.live.saveWorkout')}
          </LvCta>
          <button
            onClick={onBack}
            type={'button'}
            className={
              'lv-press mt-1 h-12 w-full rounded-full text-[16px] font-semibold text-[var(--lv-muted)]'
            }
          >
            {t('training.live.keepGoing')}
          </button>
        </div>
      </div>
    </div>
  );
};
