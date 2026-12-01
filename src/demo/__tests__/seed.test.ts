import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeTotal, loanProgress } from '../../shared/ledger';
import { PEOPLE } from '../people';
import { createDemoApi } from '../api';
import { addDays, todayIn } from '../seed';
import { SEED_FACTS } from '../seedFacts';

afterEach(() => vi.useRealTimers());

async function seeded(now = Date.parse('2026-11-14T10:00:00.000Z'), timeZone = 'Europe/London') {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  const api = createDemoApi();
  await api.seed({ timeZone });
  return api;
}
const json = async (api: ReturnType<typeof createDemoApi>, path: string, as: string = PEOPLE.mara.userId) => JSON.parse((await api.sendAs(as, 'GET', path)).body ?? '{}');

describe('the seed', () => {
  it('has the counts in the design', async () => {
    const api = await seeded();
    expect((await json(api, '/api/hh/tasks')).tasks).toHaveLength(SEED_FACTS.tasks);
    const items = (await json(api, '/api/hh/items')).items;
    expect(items).toHaveLength(SEED_FACTS.items);
    expect(items.filter((item: { ticked: boolean }) => item.ticked)).toHaveLength(1);
    expect((await json(api, '/api/hh/recipes')).recipes).toHaveLength(SEED_FACTS.recipes);
    expect((await json(api, '/api/hh/calendar')).events).toHaveLength(SEED_FACTS.events);
    expect((await json(api, '/api/hh/projects')).projects).toHaveLength(1);
  });

  it('has a proposal that Mara made and Theo has not answered', async () => {
    const api = await seeded();
    const theirs = await json(api, '/api/hh/tasks', PEOPLE.theo.userId);
    expect(theirs.proposals).toHaveLength(1);
    expect(theirs.proposals[0]).toMatchObject({ fromUserId: PEOPLE.mara.userId, toUserId: PEOPLE.theo.userId, status: 'pending' });
  });

  it('gives the loan and payments the figures in seedFacts', async () => {
    const api = await seeded();
    const { entries } = await json(api, '/api/hh/money');
    expect(computeTotal(entries, PEOPLE.mara.userId, PEOPLE.theo.userId)).toEqual(SEED_FACTS.total);
    const loan = entries.find((entry: { kind: string }) => entry.kind === 'loan');
    expect(loanProgress(entries, loan.id)).toBe(SEED_FACTS.loanPaidPence);
    expect(loan.amountPence).toBe(SEED_FACTS.loanPence);
    expect(entries.filter((entry: { status: string }) => entry.status === 'waiting')).toHaveLength(1);
  });

  it("shows Mara's private event to Theo only as busy", async () => {
    const api = await seeded();
    const asMara = JSON.stringify(await json(api, '/api/hh/calendar'));
    const asTheo = JSON.stringify(await json(api, '/api/hh/calendar', PEOPLE.theo.userId));
    expect(asMara).toContain(SEED_FACTS.privateTitle);
    expect(asTheo).not.toContain(SEED_FACTS.privateTitle);
    expect(asTheo).not.toContain(SEED_FACTS.privatePlace);
  });

  it('has a project with four ordered steps, one held by Theo, and three materials', async () => {
    const api = await seeded();
    const { projects } = await json(api, '/api/hh/projects');
    const detail = await json(api, `/api/hh/projects/${projects[0].id}`);
    expect(detail.steps).toHaveLength(4);
    expect(detail.materials).toHaveLength(3);
    expect(detail.project.ordered).toBe(true);
    expect(detail.steps.filter((step: { takenBy?: string }) => step.takenBy === PEOPLE.theo.userId)).toHaveLength(1);
  });

  it('plans the next four days from today', async () => {
    const api = await seeded();
    const { days } = await json(api, '/api/hh/plan?from=2026-11-14&to=2026-11-30');
    const withMeals = days.filter((day: { meal?: unknown }) => day.meal !== undefined).map((day: { day: string }) => day.day).sort();
    expect(withMeals).toEqual([0, 1, 2, 3].map(offset => addDays('2026-11-14', offset)));
  });
});

describe('dates', () => {
  it.each([
    ['2026-11-14T23:30:00.000Z', 'Europe/London', '2026-11-14'],
    ['2026-11-15T00:30:00.000Z', 'Europe/London', '2026-11-15'],
    ['2026-11-14T23:30:00.000Z', 'Asia/Tokyo', '2026-11-15'],
    ['2026-03-29T00:30:00.000Z', 'Europe/London', '2026-03-29'],
    ['2026-03-29T23:30:00.000Z', 'Europe/London', '2026-03-30'],
  ])('works out today at %s in %s as %s', (instant, zone, expected) => {
    expect(todayIn(Date.parse(instant), zone)).toBe(expected);
  });

  it('adds days across a month, a clock change and a leap year', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('puts the planned dinners and the events on days counted from today in the household zone', async () => {
    const api = await seeded(Date.parse('2026-11-14T23:30:00.000Z'), 'Asia/Tokyo'); // 15 November in Tokyo
    const { events } = await json(api, '/api/hh/calendar');
    expect(events.map((event: { startOn: string }) => event.startOn).sort()[0]).toBe('2026-11-15');
  });
});
