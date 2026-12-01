import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDemo, startDemoOrShowError } from '../start';

const real = {
  fetch: window.fetch,
  localStorage: Object.getOwnPropertyDescriptor(window, 'localStorage'),
  sessionStorage: Object.getOwnPropertyDescriptor(window, 'sessionStorage'),
};

afterEach(() => {
  window.fetch = real.fetch;
  if (real.localStorage) Object.defineProperty(window, 'localStorage', real.localStorage);
  if (real.sessionStorage) Object.defineProperty(window, 'sessionStorage', real.sessionStorage);
  document.documentElement.removeAttribute('data-demo-build');
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('startDemo', () => {
  it('replaces localStorage and sessionStorage with copies in memory that behave as Storage', async () => {
    window.localStorage.setItem('keep', 'real');
    await startDemo();
    expect(window.localStorage).not.toBe(real.localStorage?.value);
    expect(window.localStorage.getItem('keep')).toBeNull();
    window.localStorage.setItem('a', '1');
    window.localStorage.setItem('b', '2');
    expect(window.localStorage.length).toBe(2);
    expect(window.localStorage.key(0)).toBe('a');
    expect(Object.keys(window.localStorage).sort()).toEqual(['a', 'b']);
    window.localStorage.removeItem('a');
    expect(window.localStorage.getItem('a')).toBeNull();
    window.localStorage.clear();
    expect(window.localStorage.length).toBe(0);
    window.sessionStorage.setItem('s', '1');
    expect(window.sessionStorage.getItem('s')).toBe('1');
  });

  it('takes over fetch, seeds the household, and marks the page', async () => {
    await startDemo();
    expect(document.documentElement.getAttribute('data-demo-build')).toBe('hearthwise-demo-build');
    const me = await window.fetch('/api/auth/me');
    expect(((await me.json()) as { displayName: string }).displayName).toBe('Mara');
    const household = await window.fetch('/api/hh');
    expect(household.status).toBe(200);
  });
});

describe('startDemoOrShowError', () => {
  it('returns true when the demo starts', async () => {
    expect(await startDemoOrShowError()).toBe(true);
  });

  it('shows the start-up message in place of the page, and does not start, when seeding fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    expect(await startDemoOrShowError(async () => { throw new Error('seed failed'); })).toBe(false);
    expect(document.body.textContent).toContain('The demo could not start. Reload the page to try again.');
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('asks for a secure connection outside a secure context', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    await startDemoOrShowError(async () => { throw new Error('no crypto'); });
    expect(document.body.textContent).toContain('The demo needs a secure connection (HTTPS).');
  });
});
