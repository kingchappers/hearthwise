import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const auth = vi.hoisted(() => ({ refreshLocalAuth: vi.fn() }));
const stored = vi.hoisted(() => ({ user: undefined as string | undefined, listeners: new Set<() => void>() }));
vi.mock('~/lib/localAuth', () => auth);
vi.mock('~/lib/persistedCache', () => ({
  readStoredUser: () => stored.user,
  subscribeStoredUser: (listener: () => void) => { stored.listeners.add(listener); return () => stored.listeners.delete(listener); },
}));

import { createDemoApi } from '../../../src/demo/api';
import { setDemoApi } from '../session';
import { resetSwitchForTests, switchPerson, useCurrentPerson, useSwitching } from '../switchPerson';

const storeUser = (user: string): void => { stored.user = user; stored.listeners.forEach(listener => listener()); };

beforeEach(() => {
  stored.user = 'demo|mara';
  stored.listeners.clear();
  resetSwitchForTests();
  auth.refreshLocalAuth.mockReset();
  setDemoApi(createDemoApi());
});
afterEach(() => setDemoApi(undefined));

describe('switchPerson', () => {
  it('shows the placeholder, sets the person, refreshes sign-in, waits for the stored user, then shows the page again', async () => {
    const order: string[] = [];
    auth.refreshLocalAuth.mockImplementation(async () => { order.push('refresh'); setTimeout(() => storeUser('demo|theo'), 5); });
    const { result } = renderHook(() => ({ switching: useSwitching(), person: useCurrentPerson() }));
    expect(result.current).toEqual({ switching: false, person: 'mara' });

    let done: Promise<void> | undefined;
    await act(async () => { done = switchPerson('theo'); });
    expect(result.current.switching).toBe(true);
    await act(async () => { await done; });
    expect(order).toEqual(['refresh']);
    expect(result.current).toEqual({ switching: false, person: 'theo' });
  });

  it('waits for requests in flight before it changes the person', async () => {
    const api = createDemoApi();
    await api.seed({ timeZone: 'Europe/London' });
    setDemoApi(api);
    auth.refreshLocalAuth.mockImplementation(async () => { storeUser('demo|theo'); });
    let personWhenRefreshed = '';
    auth.refreshLocalAuth.mockImplementation(async () => { personWhenRefreshed = api.person(); storeUser('demo|theo'); });
    const pending = api.handle('GET', '/api/hh/tasks');
    expect(api.inFlight()).toBe(1);
    await act(async () => { await switchPerson('theo'); });
    await pending;
    expect(personWhenRefreshed).toBe('theo');
    expect(api.inFlight()).toBe(0);
  });

  it('does not finish until the stored user is the new person', async () => {
    auth.refreshLocalAuth.mockResolvedValue(undefined);
    let finished = false;
    let done: Promise<void> | undefined;
    await act(async () => { done = switchPerson('theo').then(() => { finished = true; }); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
    expect(finished).toBe(false);
    await act(async () => { storeUser('demo|theo'); await done; });
    expect(finished).toBe(true);
  });
});
