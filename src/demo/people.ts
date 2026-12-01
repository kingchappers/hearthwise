// The two invented people of the demo household. Emails use a reserved domain.
export const PEOPLE = {
  mara: { userId: 'demo|mara', email: 'mara@example.invalid', displayName: 'Mara' },
  theo: { userId: 'demo|theo', email: 'theo@example.invalid', displayName: 'Theo' },
} as const;

export type PersonKey = keyof typeof PEOPLE;
export const PERSON_KEYS: readonly PersonKey[] = ['mara', 'theo'];
