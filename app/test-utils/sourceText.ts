import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Every non-test source file under a directory.
export function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test-utils' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

// What a person can read: quoted strings and the text between JSX tags. Comments are left out.
// By default only text that stays on one line is read. With `multiline`, template strings and JSX text that span lines are read too.
export function readableText(source: string, options: { multiline?: boolean } = {}): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const strings = [...code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map(match => match[2]);
  const jsxPattern = options.multiline ? />([^<>{}]+)</g : />([^<>{}\n]+)</g;
  const jsx = [...code.matchAll(jsxPattern)].map(match => match[1]);
  if (!options.multiline) return [...strings, ...jsx];
  const templates = [...code.matchAll(/`((?:\\.|[^\\`])*)`/g)].map(match => match[1]).filter(text => text.includes('\n'));
  return [...strings, ...templates, ...jsx];
}
