'use client';

import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { useId, useRef, type ReactNode } from 'react';

/**
 * A button that opens a panel over the page. The browser's own dialog element keeps the keyboard
 * inside, closes on Escape and gives focus back afterwards.
 */
export function Panel(props: {
  title: string;
  button: ReactNode;
  buttonLabel?: string;
  buttonClass: string;
  children: ReactNode;
}) {
  const { title, button, buttonLabel, buttonClass, children } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={buttonLabel}
        className={buttonClass}
        onClick={() => dialog.current?.showModal()}
      >
        {button}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="drawer"
        // a click on the dialog itself, not its contents, is a click on the backdrop
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
      >
        <div className="p-5 pb-8 sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id={titleId} className="title text-2xl">
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close"
              className="press -m-2 grid size-11 shrink-0 place-items-center"
              onClick={() => dialog.current?.close()}
            >
              <XIcon size={24} weight="bold" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
