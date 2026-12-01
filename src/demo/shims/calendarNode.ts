// Stands in for the calendar's network, key and file-parsing modules. Feed links need all three, and feed writes never reach here:
// the fetch takeover answers them first. The reads that the calendar screens use do not call any of these.
const refuse = async (): Promise<never> => { throw new Error('demo_unavailable'); };

export const userCodeFor = (): string => 'unreachable';
export const encryptLink = refuse;
export const decryptLink = refuse;
export const fetchFeed = refuse;
export const parseIcs = refuse;
export const loadCalendarKey = async (): Promise<undefined> => undefined;
export const getFeedDeps = (): unknown => ({ readLink: refuse, parse: refuse, loadKey: loadCalendarKey, extraHosts: [], newId: () => globalThis.crypto.randomUUID() });
export const setFeedDeps = (): void => undefined;
export const configureCalendar = (): void => undefined;
export const realFeedDeps = getFeedDeps;
