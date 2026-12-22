'use client';

import { useId, useState, type InputHTMLAttributes } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Field({ label, hint, error, type = 'text', ...input }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === 'password';
  const note = error ?? hint;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {secret && (
          <button
            type="button"
            aria-pressed={shown}
            onClick={() => setShown(!shown)}
            className="-my-2 min-h-11 px-1 text-[0.9375rem] underline underline-offset-4"
          >
            {shown ? 'Hide' : 'Show'} password
          </button>
        )}
      </div>
      <input
        id={id}
        type={secret && shown ? 'text' : type}
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className="field"
        {...input}
      />
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1.5 text-[0.9375rem] ${error ? 'font-semibold text-pop' : ''}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}
