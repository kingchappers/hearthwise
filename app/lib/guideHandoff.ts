// How a person is sent to the welcome guide. Nothing is stored: a join passes router state, and a create sets a flag in memory
// that the household gate reads when it leaves /welcome.

export type GuideDue = 'creator' | 'joined';

export function guideDue(state: unknown): GuideDue | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const due = (state as { due?: unknown }).due;
  return due === 'creator' || due === 'joined' ? due : undefined;
}

let afterCreate = false;

export function expectGuideAfterCreate(): void {
  afterCreate = true;
}

export function cancelGuideAfterCreate(): void {
  afterCreate = false;
}

export function guideAfterCreateExpected(): boolean {
  return afterCreate;
}

export function clearGuideAfterCreate(): void {
  afterCreate = false;
}
