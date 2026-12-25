import { Leaderboard } from './Leaderboard';
import { MyCalls } from './MyCalls';
import { PredictPanel } from './PredictPanel';

/** The question about the next over, who has been right so far, and what this fan has called. */
export const Predictions = () => (
  <div className="on-grass shade grid content-start gap-x-10 gap-y-8 px-(--gutter) pt-6 pb-24 max-lg:-mx-(--gutter) max-lg:min-h-[calc(100svh-7.25rem)] lg:rounded-lg lg:p-6 xl:grid-cols-[1.35fr_1fr] xl:gap-x-14 xl:p-8">
    <PredictPanel />
    {/* as tall as the question next to it, however many fans are on it */}
    <div className="xl:contain-size">
      <Leaderboard />
    </div>
    <MyCalls />
  </div>
);
