import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../../components/layout/DefaultLayout';
import { AREAS, GENERAL, WELCOME_LINES, generalFor, helpLink } from '../guideContent';

const ROUTES = resolve(__dirname, '..', '..', 'routes');

function routeExists(path: string): boolean {
  if (path === '/') return existsSync(resolve(ROUTES, '_index.tsx'));
  const name = path.slice(1).split('/').join('.');
  return existsSync(resolve(ROUTES, `${name}.tsx`)) || existsSync(resolve(ROUTES, `${name}._index.tsx`));
}

const words = (text: string): number => text.trim().split(/\s+/).length;

describe('guide content', () => {
  it('has the seven areas and four general tips, with unique ids', () => {
    expect(AREAS.map(area => area.id)).toEqual(['tasks', 'shopping', 'recipes', 'dinners', 'money', 'calendar', 'projects']);
    expect(GENERAL.map(item => item.id)).toEqual(['offline', 'install', 'notifications', 'deleted']);
    const ids = [...AREAS, ...GENERAL].map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every area a purpose, steps and an example within the word limits', () => {
    for (const area of AREAS) {
      expect(area.purpose.length).toBeGreaterThan(0);
      expect(words(area.purpose)).toBeLessThanOrEqual(30);
      expect(area.howTo.length).toBeGreaterThanOrEqual(2);
      expect(area.howTo.length).toBeLessThanOrEqual(4);
      for (const line of [...area.howTo, area.example]) {
        expect(line.length).toBeGreaterThan(0);
        expect(words(line)).toBeLessThanOrEqual(20);
      }
    }
    for (const item of GENERAL) expect(item.lines.length).toBeGreaterThan(0);
  });

  it('marks only money as needing two people', () => {
    expect(AREAS.filter(area => area.needsTwo).map(area => area.id)).toEqual(['money']);
  });

  it('derives the welcome lines from the purposes', () => {
    expect(WELCOME_LINES).toEqual(AREAS.map(area => area.purpose));
  });

  it('links to a section by id', () => {
    expect(helpLink('money')).toBe('/help#money');
  });

  it('has an area for every tab except Settings, and for the calendar and projects', () => {
    const paths = AREAS.map(area => area.path);
    for (const item of NAV_ITEMS) {
      if (item.to === '/settings') continue;
      expect(paths, item.to).toContain(item.to);
    }
    expect(paths).toContain('/plan/calendar');
    expect(paths).toContain('/plan/projects');
  });

  it('points every area at a real route, and finds /help', () => {
    for (const area of AREAS) expect(routeExists(area.path), area.path).toBe(true);
    expect(routeExists('/help')).toBe(true);
    expect(routeExists('/nowhere')).toBe(false);
  });
});

describe('the general tips in the demo', () => {
  it('are the real ones in a normal build', () => {
    expect(generalFor(false)).toBe(GENERAL);
  });

  it('keep the same ids, so a link to a tip still opens it, and say what the demo cannot do', () => {
    const demo = generalFor(true);
    expect(demo.map(item => item.id)).toEqual(GENERAL.map(item => item.id));
    const text = (id: string): string => demo.find(item => item.id === id)!.lines.join(' ');
    expect(text('offline')).toContain('not saved');
    expect(text('install')).toContain('cannot be installed');
    expect(text('notifications')).toContain('need a real account');
    expect(demo.find(item => item.id === 'deleted')).toEqual(GENERAL.find(item => item.id === 'deleted'));
  });
});
