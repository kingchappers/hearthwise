// Stands in for node:crypto in the demo bundle. Only invites and push use hashing and random bytes, and the demo never runs them.
export const randomUUID = (): string => globalThis.crypto.randomUUID();
export const randomBytes = (): never => { throw new Error('demo_unavailable'); };
export const createHash = (): never => { throw new Error('demo_unavailable'); };
