import type { DemoApi } from '../../src/demo/api';

// The in-page API of this visit, kept so the banner can switch the current person. There is one per page load.
let api: DemoApi | undefined;

export const setDemoApi = (next: DemoApi | undefined): void => { api = next; };

export function demoApi(): DemoApi {
  if (!api) throw new Error('The demo has not started');
  return api;
}
