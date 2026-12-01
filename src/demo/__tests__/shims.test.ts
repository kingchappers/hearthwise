import { describe, expect, it } from 'vitest';
import * as calendarNode from '../shims/calendarNode';
import * as awsSns from '../shims/awsSns';
import * as crypto from '../shims/crypto';
import * as idb from '../shims/idbKeyval';
import { DynamoStore, SqliteStore } from '../unavailableStore';

describe('the node:crypto stand-in', () => {
  it('makes a UUID from the Web Crypto global', () => {
    expect(crypto.randomUUID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('refuses hashing and random bytes, which only invites and push use', () => {
    expect(() => crypto.createHash()).toThrow('demo_unavailable');
    expect(() => crypto.randomBytes()).toThrow('demo_unavailable');
  });
});

describe('the idb-keyval stand-in', () => {
  it('stores, reads, lists and deletes in memory', async () => {
    await idb.set('a', 1);
    await idb.set('b', 2);
    expect(await idb.get('a')).toBe(1);
    expect(await idb.keys()).toEqual(expect.arrayContaining(['a', 'b']));
    await idb.del('a');
    expect(await idb.get('a')).toBeUndefined();
    await idb.clear();
    expect(await idb.keys()).toEqual([]);
  });

  it('carries the demo marker, so a production build that bundles it fails the production check', () => {
    expect(idb.marker).toBe('hearthwise-demo-build');
  });
});

describe('the calendar stand-in', () => {
  it('exports every name the demo-reachable code imports', () => {
    for (const name of ['userCodeFor', 'encryptLink', 'decryptLink', 'getFeedDeps', 'fetchFeed', 'parseIcs', 'loadCalendarKey']) {
      expect(calendarNode, name).toHaveProperty(name);
    }
  });

  it('refuses to read, parse or encrypt a feed, and finds no key', async () => {
    await expect(calendarNode.fetchFeed()).rejects.toThrow('demo_unavailable');
    await expect(calendarNode.parseIcs()).rejects.toThrow('demo_unavailable');
    await expect(calendarNode.encryptLink()).rejects.toThrow('demo_unavailable');
    expect(await calendarNode.loadCalendarKey()).toBeUndefined();
  });
});

describe('the unavailable stores', () => {
  it('throw when they are used, because the demo has no database', () => {
    expect(() => new DynamoStore()).toThrow('demo_unavailable');
    expect(() => DynamoStore.fromEnv()).toThrow('demo_unavailable');
    expect(() => new SqliteStore()).toThrow('demo_unavailable');
  });
});

describe('the SNS stand-in', () => {
  it('exports the two names the security events use, and refuses to send', () => {
    expect(awsSns).toHaveProperty('SNSClient');
    expect(awsSns).toHaveProperty('PublishCommand');
    expect(() => new awsSns.SNSClient()).toThrow('demo_unavailable');
  });
});
