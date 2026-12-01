import { useSyncExternalStore } from 'react';
import { PEOPLE, type PersonKey } from '../../src/demo/people';
import { refreshLocalAuth } from '~/lib/localAuth';
import { readStoredUser, subscribeStoredUser } from '~/lib/persistedCache';
import { demoApi } from './session';

// Who the visitor is, and whether a switch is under way. This is kept outside React on purpose: when the stored user changes,
// `HouseholdProvider` (above the whole app) builds a new client and every component below it is mounted again, so state held in a
// component would be lost before the switch finishes.
interface SwitchState {
  switching: boolean;
  person: PersonKey;
}

let state: SwitchState = { switching: false, person: 'mara' };
const listeners = new Set<() => void>();

function update(next: Partial<SwitchState>): void {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSwitching = (): boolean => useSyncExternalStore(subscribe, () => state.switching, () => false);
export const useCurrentPerson = (): PersonKey => useSyncExternalStore(subscribe, () => state.person, () => 'mara');
export const beginSwitching = (): void => update({ switching: true });
export const endSwitching = (): void => update({ switching: false });
export const resetSwitchForTests = (): void => update({ switching: false, person: 'mara' });

const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

// The order matters. The page content is replaced first, so no screen shows one person against the other's data. Then the demo waits
// for requests in flight, so none is answered as the wrong person; changes the person; asks local sign-in who is signed in; and waits
// until the stored user is the new person, which is when the new client exists. Only then does the page come back.
export async function switchPerson(person: PersonKey): Promise<void> {
  beginSwitching();
  try {
    const api = demoApi();
    while (api.inFlight() > 0) await wait(10);
    api.setPerson(person);
    await refreshLocalAuth();
    await new Promise<void>(resolve => {
      const arrived = (): boolean => readStoredUser() === PEOPLE[person].userId;
      if (arrived()) { resolve(); return; }
      const stop = subscribeStoredUser(() => { if (arrived()) { stop(); resolve(); } });
    });
    update({ person });
  } finally {
    endSwitching();
  }
}
