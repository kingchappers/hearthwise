// Stands in for idb-keyval in the demo build, so nothing is saved to IndexedDB and a reload starts empty.
import { DEMO_MARKER } from '../marker';

const map = new Map<unknown, unknown>();

export const marker = DEMO_MARKER;
export const get = async (key: unknown): Promise<unknown> => map.get(key);
export const set = async (key: unknown, value: unknown): Promise<void> => { map.set(key, value); };
export const del = async (key: unknown): Promise<void> => { map.delete(key); };
export const keys = async (): Promise<unknown[]> => [...map.keys()];
export const clear = async (): Promise<void> => { map.clear(); };
export const createStore = (): undefined => undefined;
