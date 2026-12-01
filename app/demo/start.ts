import { createDemoApi } from '../../src/demo/api';
import { DEMO_MARKER } from '../../src/demo/marker';
import { installDemoFetch } from './installFetch';
import { setDemoApi } from './session';

// A Storage that lives in memory. A reload starts it empty, so nothing from an earlier visit comes back.
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  const storage = {
    get length() { return map.size; },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
  // Object.keys on a Storage lists its keys, and the app reads them that way.
  return new Proxy(storage, {
    ownKeys: () => [...map.keys()],
    getOwnPropertyDescriptor: (target, key) => (typeof key === 'string' && map.has(key)
      ? { enumerable: true, configurable: true, value: map.get(key) }
      : Reflect.getOwnPropertyDescriptor(target, key)),
  }) as unknown as Storage;
}

// Runs before the first render of the demo build: the browser's storage is replaced, the whole backend is made and seeded, and fetch is
// taken over, so no request ever reaches the network and nothing is saved.
export async function startDemo(): Promise<void> {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(window, name, { value: memoryStorage(), configurable: true });
  }
  const api = createDemoApi();
  await api.seed();
  setDemoApi(api);
  installDemoFetch(api, window);
  document.documentElement.setAttribute('data-demo-build', DEMO_MARKER);
}

// Hydration must not run after a failed start: fetch was not taken over, so the app's requests would reach the network.
export async function startDemoOrShowError(start: () => Promise<void> = startDemo): Promise<boolean> {
  try {
    await start();
    return true;
  } catch (error) {
    console.error('Could not start the demo:', error instanceof Error ? error.name : 'Error');
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = window.isSecureContext
      ? 'The demo could not start. Reload the page to try again.'
      : 'The demo needs a secure connection (HTTPS). Open this page over HTTPS.';
    document.body.replaceChildren(message);
    return false;
  }
}
