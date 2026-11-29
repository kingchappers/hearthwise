import { describe, expect, it } from 'vitest';
import { readableText } from '../sourceText';

describe('readableText', () => {
  it('reads one-line strings and JSX text by default', () => {
    expect(readableText(`const a = 'Hello there';`)).toEqual(['Hello there']);
    expect(readableText('<p>Hello there</p>')).toEqual(['Hello there']);
  });

  it('does not read a template string that spans lines by default', () => {
    const source = 'const a = `first line\nsecond line`;';
    expect(readableText(source)).toEqual([]);
  });

  it('reads a template string that spans lines with multiline', () => {
    const source = 'const a = `first line\nsecond line`;';
    expect(readableText(source, { multiline: true })).toEqual(['first line\nsecond line']);
  });

  it('does not read JSX text that spans lines by default', () => {
    expect(readableText('<p>\n  an overdue thing\n</p>')).toEqual([]);
  });

  it('reads JSX text that spans lines with multiline', () => {
    const lines = readableText('<p>\n  an overdue thing\n</p>', { multiline: true });
    expect(lines.some(line => /overdue/.test(line))).toBe(true);
  });

  it('leaves comments out with multiline', () => {
    expect(readableText(`// 'overdue'\n/* 'missed' */\nconst a = 1;`, { multiline: true })).toEqual([]);
  });
});
