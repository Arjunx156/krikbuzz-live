import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { Leaderboard } from './Leaderboard';
import { MyCalls } from './MyCalls';
import { PredictPanel } from './PredictPanel';

/**
 * The question about the next over, who has been right so far, and what this fan has predicted. It is
 * on the cloth of the side that has to bowl that over.
 */
export function Predictions() {
  const bowling = useMatch((state) => scorelineOf(state)?.bowling);
  return (
    <div
      data-team={bowling}
      className="on-cloth folds grid content-start gap-x-10 gap-y-8 px-(--gutter) pt-7 pb-24 max-lg:-mx-(--gutter) max-lg:min-h-[calc(100svh-7.25rem)] lg:rounded-lg lg:p-6 xl:grid-cols-[1.35fr_1fr] xl:gap-x-14 xl:p-8"
    >
      <PredictPanel />
      {/* as tall as the question next to it, however many fans are on it */}
      <div className="xl:contain-size">
        <Leaderboard />
      </div>
      <MyCalls />
    </div>
  );
}
