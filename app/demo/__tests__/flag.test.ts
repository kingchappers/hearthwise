import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDemo } from '../flag';

afterEach(() => vi.unstubAllEnvs());

describe('isDemo', () => {
  it('is false in a normal build', () => {
    expect(isDemo()).toBe(false);
  });

  it('is true only when VITE_DEMO is the string true', () => {
    vi.stubEnv('VITE_DEMO', 'true');
    expect(isDemo()).toBe(true);
    vi.stubEnv('VITE_DEMO', '1');
    expect(isDemo()).toBe(false);
  });
});
