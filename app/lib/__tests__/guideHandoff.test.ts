import { beforeEach, describe, expect, it } from 'vitest';
import {
  cancelGuideAfterCreate, clearGuideAfterCreate, expectGuideAfterCreate, guideAfterCreateExpected, guideDue,
} from '../guideHandoff';

describe('guideDue', () => {
  it('accepts creator and joined', () => {
    expect(guideDue({ due: 'creator' })).toBe('creator');
    expect(guideDue({ due: 'joined' })).toBe('joined');
  });

  it.each([undefined, null, 'creator', 3, {}, { due: 'other' }, { due: 1 }, { due: undefined }])('ignores %j', state => {
    expect(guideDue(state)).toBeUndefined();
  });
});

describe('the create flag', () => {
  beforeEach(() => clearGuideAfterCreate());

  it('is off until it is expected', () => {
    expect(guideAfterCreateExpected()).toBe(false);
  });

  it('is set by expect and read without being used up', () => {
    expectGuideAfterCreate();
    expect(guideAfterCreateExpected()).toBe(true);
    expect(guideAfterCreateExpected()).toBe(true);
  });

  it('is cleared by cancel and by clear', () => {
    expectGuideAfterCreate();
    cancelGuideAfterCreate();
    expect(guideAfterCreateExpected()).toBe(false);
    expectGuideAfterCreate();
    clearGuideAfterCreate();
    expect(guideAfterCreateExpected()).toBe(false);
  });
});
