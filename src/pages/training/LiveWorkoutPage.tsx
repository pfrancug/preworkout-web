import { LiveStart } from '@components/live/LiveStart';
import { LiveWorkoutView } from '@components/live/LiveWorkoutView';
import { useLiveSession } from '@hooks/useLiveSession';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';

/**
 * "Prowadź trening" / Live workout (`/live`, `/live?plan=&day=`): full screen
 * over the app with its own visual language (scoped in live.css). With a running session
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
    showSession ? (
      <LiveWorkoutView session={session} />
    ) : (
      <LiveStart dayId={dayId} planId={planId} />
    ),
    document.body,
  );
};
