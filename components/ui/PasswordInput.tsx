"use client";

import { useState } from "react";

export function PasswordInput({
  id,
  name,
  autoComplete,
  minLength,
  label,
  hint,
  placeholder,
}: {
  id: string;
  name: string;
  autoComplete: string;
  minLength?: number;
  label: string;
  hint?: string;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          placeholder={placeholder}
          className="input pr-12"
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted hover:text-ink"
        >
          {visible ? (
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M3 3l14 14M8.5 8.6a2.4 2.4 0 003.3 3.3" />
              <path d="M6.2 6.4C4.5 7.5 3 9.3 2.5 10c1 1.6 3.4 4.2 7.5 4.2 1 0 1.9-.2 2.7-.6" />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M2.5 10C3.5 8.4 5.9 5.8 10 5.8s6.5 2.6 7.5 4.2c-1 1.6-3.4 4.2-7.5 4.2S3.5 11.6 2.5 10z" />
              <circle cx="10" cy="10" r="2.2" />
            </svg>
          )}
        </button>
      </div>
      {hint ? <p className="mt-1 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}
