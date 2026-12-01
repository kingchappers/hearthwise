// Stands in for the DynamoDB and SQLite stores, which `src/store/index.ts` imports lazily. The demo sets its own in-memory store.
const unavailable = (): never => { throw new Error('demo_unavailable'); };

export class DynamoStore {
  static fromEnv(): never { return unavailable(); }
  constructor() { unavailable(); }
}

export class SqliteStore {
  constructor() { unavailable(); }
}

export const prefixUpperBound = unavailable;
