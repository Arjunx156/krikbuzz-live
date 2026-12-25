'use client';

import { BellIcon } from '@phosphor-icons/react/dist/csr/Bell';
import { BellRingingIcon } from '@phosphor-icons/react/dist/csr/BellRinging';
import { useEffect, useState } from 'react';
import { Panel } from '@/components/Panel';
import { useAlerts } from '@/lib/alerts';
import { useMatch, useMatchId } from '@/lib/match';

/** A notification for every wicket, also when the page is closed. */
export function AlertsButton() {
  const matchId = useMatchId();
  const instance = useMatch((state) => state.balls.at(-1)?.instance ?? 0);
  const { alerts, load } = useAlerts();
  useEffect(load, [load]);
  const until = alerts?.matchId === matchId ? alerts.untilInstance : -1;
  const isOn = until >= instance;
  const Bell = isOn ? BellRingingIcon : BellIcon;
  return (
    <Panel
      title="Wicket alerts"
      buttonLabel={isOn ? 'Wicket alerts, on' : 'Wicket alerts'}
      buttonClass="press grid size-11 place-items-center"
      button={<Bell size={24} weight={isOn ? 'fill' : 'bold'} aria-hidden />}
    >
      {isOn ? <On until={until > instance ? 'the next match' : 'this match'} /> : <Off />}
    </Panel>
  );
}

function On({ until }: { until: string }) {
  const turnOff = useAlerts((state) => state.turnOff);
  return (
    <>
      <p>You will hear about every wicket until {until} ends, even with this page closed.</p>
      <button type="button" className="button button-quiet mt-5" onClick={() => void turnOff()}>
        Turn off
      </button>
    </>
  );
}

function Off() {
  const matchId = useMatchId();
  const offline = useMatch((state) => state.connection.phase === 'offline');
  // the server lets somebody who comes for a chase stay for the match after it
  const chasing = useMatch((state) => state.balls.at(-1)?.innings === 2);
  const { problem, turnOn } = useAlerts();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    await turnOn(matchId);
    setBusy(false);
  };
  return (
    <>
      <p>
        Get a notification when a wicket falls, even with this page closed. They stop by themselves
        when {chasing ? 'the next match' : 'this match'} ends.
      </p>
      <p className="mt-3 text-soft">
        {busy
          ? 'Your browser is setting this up. The first time can take half a minute.'
          : 'The first one comes right away, so you can see it works.'}
      </p>
      <p role="status" className="mt-4 font-semibold text-out empty:hidden">
        {offline ? 'Alerts need a connection.' : problem}
      </p>
      <button
        type="button"
        className="button mt-5"
        disabled={busy || offline}
        onClick={() => void start()}
      >
        {busy ? 'Turning on' : 'Turn on alerts'}
      </button>
    </>
  );
}
