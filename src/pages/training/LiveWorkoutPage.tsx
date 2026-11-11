import { LiveStart } from '@components/live/LiveStart';
import { LiveWorkoutView } from '@components/live/LiveWorkoutView';
import { useLiveSession } from '@hooks/useLiveSession';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';

/**
 * "Prowadź trening" / Live workout (`/live`, `/live?plan=&day=`): full screen
 * over the app (own header, thumb dock, safe areas). With a running session
 * it shows the session; a link to another plan day shows the start screen
 * with a warning first.
 */
export const LiveWorkoutPage = () => {
  const { session } = useLiveSession();
  const [params] = useSearchParams();
  const dayId = params.get('day');
  const planId = params.get('plan');
  const wantsOther = !!dayId && session?.planDayId !== dayId;
  const showSession = !!session && !wantsOther && params.get('new') === null;

  return createPortal(
    <div
      className={
        'fixed inset-0 z-40 flex h-dvh flex-col bg-background text-foreground'
      }
    >
      {showSession ? (
        <LiveWorkoutView session={session} />
      ) : (
        <LiveStart dayId={dayId} planId={planId} />
      )}
    </div>,
    document.body,
  );
};
