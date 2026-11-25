"use client";

import "./globals.css";

/** Last resort when the whole app (root layout) fails. Has to bring its own <html> and <body>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans text-[14px] leading-5 antialiased">
        <main className="flex min-h-dvh items-center justify-center bg-bg p-4">
          <div role="alert" className="w-full max-w-[400px] rounded-xl border border-border bg-surface p-8 text-center shadow-overlay">
            <h1 className="text-[20px] font-bold text-text">Something went wrong</h1>
            <p className="mt-1.5 text-[14px] leading-[21px] text-text2">Connect couldn’t load. Try again in a moment.</p>
            <div className="mt-6 flex justify-center gap-2">
              <button type="button" onClick={reset} className="inline-flex h-10 items-center rounded-md bg-brand px-5 text-[14px] font-semibold text-on-brand hover:bg-brand-hover">Try again</button>
              {/* A full page load on purpose: the app's own navigation may be what broke */}
              <a href="/" className="inline-flex h-10 items-center rounded-md px-5 text-[14px] font-semibold text-text hover:bg-hover">Go to Home</a>
            </div>
            {error.digest && <p className="mt-5 text-[12px] text-muted">Code for support: <span className="font-mono select-all">{error.digest}</span></p>}
          </div>
        </main>
      </body>
    </html>
  );
}
