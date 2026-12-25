'use client';

import { ListIcon } from '@phosphor-icons/react/dist/csr/List';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOffline } from '@/lib/offline';
import { usePrefs, type Prefs } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { Panel } from './Panel';

const SWITCHES: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: 'still', label: 'No animation', hint: 'New balls and scores appear without moving.' },
  {
    key: 'buzz',
    label: 'Buzz on wickets',
    hint: 'Phones that can vibrate, while the page is open.',
  },
  {
    key: 'announceAll',
    label: 'Announce every ball',
    hint: 'For screen readers. Normally only the big moments are read out.',
  },
];

export function Menu() {
  const prefs = usePrefs();
  const { session, logOut } = useSession();
  const here = usePathname();
  const next = `?next=${encodeURIComponent(here)}`;
  const link = 'link press inline-flex min-h-11 items-center font-semibold';

  return (
    <Panel
      title="Settings"
      buttonLabel="Settings and account"
      buttonClass="press -mr-2.5 grid size-11 place-items-center"
      button={<ListIcon size={26} weight="bold" aria-hidden />}
    >
      <ul className="space-y-5">
        {SWITCHES.map(({ key, label, hint }) => (
          <li key={key}>
            <label className="flex cursor-pointer items-start justify-between gap-6">
              <span>
                <span className="block text-lg font-semibold">{label}</span>
                <span className="block text-[0.9375rem] text-soft">{hint}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={prefs[key]}
                onChange={(event) => prefs.change({ [key]: event.target.checked })}
              />
            </label>
          </li>
        ))}
      </ul>
      <OnThisDevice />
      <div className="mt-8 flex flex-wrap items-center gap-x-6 border-t border-line pt-3">
        {session ? (
          <>
            <p className="basis-full pt-2">
              Logged in as <b className="font-semibold">{session.user.name}</b>
            </p>
            {session.user.role === 'admin' && (
              <Link href="/admin" className={link}>
                Match controls
              </Link>
            )}
            <button type="button" className={link} onClick={logOut}>
              Log out
            </button>
          </>
        ) : (
          <>
            <Link href={`/login${next}`} className={link}>
              Log in
            </Link>
            <Link href={`/signup${next}`} className={link}>
              Sign up
            </Link>
          </>
        )}
        <Link href="/status" className={link}>
          Server status
        </Link>
      </div>
    </Panel>
  );
}

/** Says so once the page can be opened without a connection, and installs the app where it can. */
function OnThisDevice() {
  const { ready, install } = useOffline();
  if (!ready) return null;
  return (
    <div className="mt-8 border-t border-line pt-5">
      <p className="text-lg font-semibold">Works without a connection</p>
      <p className="text-[0.9375rem] text-soft">
        This page and the last score you saw are kept on this device.
      </p>
      {install && (
        <button
          type="button"
          className="button mt-4"
          onClick={() => {
            void install.prompt();
            useOffline.setState({ install: null }); // a browser lets us ask once
          }}
        >
          Install app
        </button>
      )}
    </div>
  );
}
