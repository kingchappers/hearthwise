// What the seed contains, in numbers, so a test can check the seed and a reader can see it without running it.
export const SEED_FACTS = {
  tasks: 6,
  items: 6,
  recipes: 2,
  events: 4,
  // As Mara sees it: Theo owes her half of the plumber and what is left of the loan.
  total: { direction: 'toMe', pence: 20100 },
  loanPence: 30000,
  loanPaidPence: 12000,
  privateTitle: 'Mara private appointment',
  privatePlace: 'Hidden place',
} as const;
