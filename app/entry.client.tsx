import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";

// The demo build starts its in-page backend before the first render. The check is written as this exact comparison so Vite removes the
// import, and with it all demo code, from every other build.
async function main(): Promise<void> {
  if (import.meta.env.VITE_DEMO === 'true') {
    const { startDemoOrShowError } = await import('./demo/start');
    if (!(await startDemoOrShowError())) return;
  }
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <HydratedRouter />
      </StrictMode>,
    );
  });
}

void main();
