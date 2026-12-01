import { hhPk, membershipKey, memberSk, metaKey } from '../household/keys';
import { createHousehold } from '../household/households';
import { DEFAULT_SETTINGS } from '../shared/household';
import { getStore } from '../store';
import { PEOPLE } from './people';
import { SEED_FACTS } from './seedFacts';
import type { DemoResponse } from './api';

export interface SeedOptions {
  // The household's time zone, which sets what "today" is. The visitor's browser zone by default.
  timeZone?: string;
}

type Send = (userId: string, method: string, url: string, body?: unknown) => Promise<DemoResponse>;

// The date in a time zone, as YYYY-MM-DD.
export function todayIn(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

const MARA = PEOPLE.mara.userId;
const THEO = PEOPLE.theo.userId;

// Writes the household and its two members straight into the store (the usual way in is an invite with a token), then everything
// else through the API, so per-field times, agreement and holds follow the real rules.
export async function seedDemo(send: Send, options: SeedOptions = {}): Promise<void> {
  const now = Date.now();
  const timeZone = options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = todayIn(now, timeZone);
  const at = (days: number): string => addDays(today, days);
  const uuid = (): string => globalThis.crypto.randomUUID();

  const { householdId } = await createHousehold(getStore(), { userId: MARA, name: 'The Hearth', timezone: timeZone, displayName: PEOPLE.mara.displayName, nowMs: now });
  await getStore().put({ PK: hhPk(householdId), SK: memberSk(THEO), displayName: PEOPLE.theo.displayName, settings: DEFAULT_SETTINGS, joinedAt: new Date(now).toISOString() });
  await getStore().put({ ...membershipKey(THEO), householdId });
  await getStore().transact([{ update: metaKey(householdId), set: { memberCount: 2 }, ifEquals: { memberCount: 1 } }]);

  async function write(userId: string, method: string, url: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const res = await send(userId, method, url, { mutationId: uuid(), ...body });
    if (res.status >= 300) throw new Error(`The demo seed failed at ${method} ${url}: ${res.status}`);
    return res.body ? JSON.parse(res.body) : {};
  }

  // Tasks
  // A task for the other person needs their say, so each person creates their own.
  const task = (title: string, assignee: string, dueOn: string, repeat: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const id = uuid();
    return write(assignee === THEO ? THEO : MARA, 'POST', '/api/hh/tasks', { id, title, assignee, repeat, dueOn, ...extra }).then(() => id);
  };
  await task('Put the bins out', 'either', today, { type: 'after', days: 7 }, { energy: 'small' });
  await task('Water the plants', THEO, today, { type: 'none' });
  await task('Book the boiler service', 'either', at(5), { type: 'none' });
  await task('Wash the bedding', MARA, at(2), { type: 'after', days: 14 });
  await task('Call the insurer', THEO, at(7), { type: 'none' });
  const recycling = await task('Sort the recycling', 'either', at(1), { type: 'none' });
  await write(MARA, 'POST', '/api/hh/proposals', { id: uuid(), taskId: recycling, baseRuleVersion: 1, change: { kind: 'edit', set: { assignee: THEO } } });

  // Shopping
  const bread = uuid();
  for (const text of ['Milk', 'Eggs', 'Tomatoes', 'Coffee', 'Washing-up liquid']) await write(MARA, 'PUT', `/api/hh/items/${uuid()}`, { text, textAt: now });
  await write(MARA, 'PUT', `/api/hh/items/${bread}`, { text: 'Bread', textAt: now });
  await write(MARA, 'PUT', `/api/hh/items/${bread}`, { ticked: true, tickedAt: now + 1 });

  // Recipes and dinners
  const chilli = uuid();
  const bake = uuid();
  await write(MARA, 'PUT', `/api/hh/recipes/${chilli}`, {
    title: 'Veg chilli', titleAt: now, servings: 4, servingsAt: now,
    ingredients: ['1 onion', '2 tins kidney beans', '1 tin chopped tomatoes'], ingredientsAt: now,
    steps: ['Fry the onion.', 'Add the rest and simmer for 30 minutes.'], stepsAt: now,
  });
  await write(THEO, 'PUT', `/api/hh/recipes/${bake}`, {
    title: 'Pasta bake', titleAt: now, servings: 4, servingsAt: now,
    ingredients: ['300 g pasta', '1 jar tomato sauce', '150 g cheese'], ingredientsAt: now,
    steps: ['Boil the pasta.', 'Mix with the sauce, top with cheese and bake for 20 minutes.'], stepsAt: now,
  });
  const dinners: Record<string, unknown>[] = [
    { title: 'Veg chilli', recipeId: chilli, servings: 4 }, { title: 'Pasta bake', recipeId: bake, servings: 4 }, { title: 'Takeaway' }, { title: 'Pasta bake', recipeId: bake, servings: 4 },
  ];
  for (const [offset, meal] of dinners.entries()) await write(MARA, 'PUT', `/api/hh/plan/${at(offset)}`, { meal, mealAt: now });

  // Money: an expense waiting for Theo, an agreed expense, and a loan with two payments
  const money = async (userId: string, body: Record<string, unknown>) => {
    const id = uuid();
    await write(userId, 'PUT', `/api/hh/money/${id}`, { ...body, descriptionAt: now, on: today, onAt: now });
    return id;
  };
  const agree = (userId: string, id: string) => write(userId, 'POST', `/api/hh/money/${id}/respond`, { response: 'agree', version: 1 });
  await money(MARA, { kind: 'expense', paidBy: MARA, amountPence: 6340, sharePence: 3170, description: 'Weekly shop' });
  await agree(THEO, await money(MARA, { kind: 'expense', paidBy: MARA, amountPence: 4200, sharePence: 2100, description: 'Plumber callout' }));
  const loan = await money(MARA, { kind: 'loan', paidBy: MARA, amountPence: SEED_FACTS.loanPence, sharePence: SEED_FACTS.loanPence, description: 'Rent shortfall' });
  await agree(THEO, loan);
  for (const pence of [7000, 5000]) {
    await agree(MARA, await money(THEO, { kind: 'payment', paidBy: THEO, amountPence: pence, sharePence: pence, loanId: loan, description: 'Paid back' }));
  }

  // Calendar
  const event = (userId: string, title: string, extra: Record<string, unknown>) => write(userId, 'PUT', `/api/hh/calendar/${uuid()}`, {
    kind: 'event', title, titleAt: now, startOn: today, allDay: false, startTime: '19:00', durationMin: 90, repeat: { type: 'none' }, scheduleAt: now,
    who: 'both', private: false, peopleAt: now, ...extra,
  });
  await event(MARA, 'Dinner out', {});
  await event(MARA, SEED_FACTS.privateTitle, { startTime: '10:30', durationMin: 45, who: MARA, private: true, place: SEED_FACTS.privatePlace, placeAt: now, notes: 'Hidden notes', notesAt: now });
  await event(THEO, 'Team away day', { startOn: at(2), startTime: '09:00', durationMin: 480, who: THEO });
  await event(MARA, 'Kite day', { startOn: at(3), allDay: true, startTime: undefined, durationMin: undefined });

  // A project: four ordered steps, one with an energy mark and one held by Theo, and three materials
  const project = uuid();
  await write(MARA, 'PUT', `/api/hh/projects/${project}`, { title: 'Paint the hall', titleAt: now, ordered: true, orderedAt: now });
  const steps: string[] = [];
  for (const [index, text] of ['Move the shoes and coats', 'Fill the holes and sand', 'Paint the first coat', 'Paint the second coat'].entries()) {
    const id = uuid();
    steps.push(id);
    await write(MARA, 'PUT', `/api/hh/projects/${project}/steps/${id}`, {
      text, textAt: now, position: ['i', 'j', 'k', 'l'][index], positionAt: now, ...(index === 1 ? { energy: 'small', energyAt: now } : {}),
    });
  }
  await write(THEO, 'POST', `/api/hh/projects/${project}/steps/${steps[2]}/take`);
  for (const text of ['2.5 litres of paint', 'Masking tape', 'Fine sandpaper']) await write(MARA, 'PUT', `/api/hh/projects/${project}/materials/${uuid()}`, { text, textAt: now });
}
