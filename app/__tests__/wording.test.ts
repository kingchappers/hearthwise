import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readableText, sourceFiles } from '../test-utils/sourceText';

const APP = resolve(__dirname, '..');
const BANNED = /\b(overdue|missed|streak|late|failed to complete)\b/i;
// Phase 2 also avoids these. They are tested only against the meal files, because "Forgot your password?" and similar words in the
// sign-in screens are not about a plan or a recipe.
const BANNED_PHASE_2 = /\b(forgot|skipped|incomplete|missing|unplanned)\b/i;
// Phase 3 also avoids these in the money files, so that nothing there reads as blame. They are tested only against those files.
const BANNED_PHASE_3 = /\b(owe|owes|owed|debt|debts|unpaid|behind)\b/i;
const MONEY_LIB = ['money', 'moneyKeys', 'moneyOverlay', 'moneyForm', 'moneyText'];
// The fixed fragments of the design's Wording table, each of which must appear in what a person can read in the money files.
const MONEY_PHRASES = [
  'to settle, from', 'All square', 'Waiting for', 'Not saved yet', 'wants to check this one', 'Change waiting for', 'paid back', 'Needs another look', 'Show settled',
  'Change not made', 'Everything is settled', 'No money entries yet. Add one when you share a cost or lend money.', 'Delete waiting for', 'If this loan is deleted, its payments are kept and still count in the total.',
  'That entry changed. Please look at it again.', 'to agree to this change.', 'Adding or agreeing needs the two people this ledger is between.', 'This household has reached 2,000 entries.',
];
// Phase 4 also avoids these in the calendar files: nothing there reads as an alarm or a failure.
// Single words in quotes (a status of 'error') are code, so only a sentence is held to the rule.
const BANNED_PHASE_4 = /\b(failed|failure|error|errors|alert|warning)\b/i;
const SENTENCE = /\s/;
const TIMELINE_WORDS = join(APP, '..', 'src', 'shared', 'timeline.ts');
const CALENDAR_LIB = ['calendar', 'calendarKeys', 'calendarOverlay', 'calendarForm', 'calendarText', 'imported', 'useOnline'];
// The fixed fragments of the design's Wording table that this step builds, each of which must appear in what a person can read.
const CALENDAR_PHRASES = [
  'Not saved yet', 'Nothing more today', 'Now: nothing on', 'Only you can see the details.', 'sees that you are busy.', 'Busy', 'Times are shown in', 'Nothing on', 'Due: ',
  'Dinner: ', 'Skip this day', 'Not saved: this event is now private.', 'This household has reached 500 events.', 'Open the calendar', 'Now and next', 'Dinners', 'Calendar',
  'Add a title.', 'Routine, like Wind down', 'Both of you', 'Loading the calendar',
  // Step 6: the feeds, in the design's words.
  'Updated ', 'Last updated ', 'We can read links from Google, Outlook, Apple and Proton calendars.', 'That does not look like a link.', 'We could not read that link.',
  'The link stopped working. You may need a new one from ', ' did not answer. We will try again soon.', 'That address did not give us a calendar.',
  'That calendar is too big for us to read.', 'We need a link that starts with https:// or webcal://.', 'Google can take many hours to show changes on its links.',
  ' too often to show', 'Showing the nearest 2,000', 'Needs a signal', 'Link needs to be added again',
  'Calendars are not set up on this server', 'Not saved for offline yet', 'Time may be an hour out', 'Try again later', 'Checking the link...',
  'That is the most calendars we can add', 'No calendars added yet',
  // The weekends view (HOA-64).
  'Some items may not be showing yet', 'This weekend',
];
// Phase 5 also avoids these in the projects files: nothing there reads as pressure, blame or a verdict on a plan. "claim" and "assign" are
// never on screen (phase 4 uses "claim" for a send-once record, and both read as adversarial).
const BANNED_PHASE_5 = /\b(over budget|overspent|overrun|behind schedule|stuck|stalled|blocked|abandoned|unfinished|undone|conflict|rejected|lost|claim|assign)\b/i;
const PROJECT_PHRASES = [
  'Not started', 'On it', 'Done', "Take this step", 'Give this step back', 'Not saved yet', 'Not saved for offline yet', 'No projects yet. Add one when you start a bigger job.',
  'This household has reached 60 projects.', 'The other person changed this after you saved yours. Your words are kept here:', 'Mark as finished', 'Finished', 'Reopen this project',
  ' already has this', 'Last changed by ', 'On it for ',
  'Add to the shopping list', 'On the list', 'Already on the list', 'Added earlier, and since cleared',
  'Planned for ', 'No day planned', 'Add a cost', 'Not in Money. This is only for the project.', 'Spent so far ', 'Estimate ',
];
// The costs read as figures, never as a verdict or a settling up: nothing says over, under or on budget, who paid, or settle.
const COST_VERDICT = /\b(over budget|under budget|on budget|overspent|overspend|who paid|paid by|settle|settled|settling|owe|owes|owed|debt|unpaid|behind)\b/i;
const MEAL_LIB = ['recipes', 'recipeOverlay', 'plan', 'planOverlay', 'cookingState', 'reviewState', 'recipeDraft', 'wakeLock'];
// The fixed phrases the design promises, each of which must appear in what a person can read in the meal files.
const FIXED_PHRASES = [
  'Nothing planned yet', 'Tonight', 'Choose an easy dinner', 'Make this tonight', 'Add to shopping list', 'I have this', 'Not adding', 'On the list',
  'Not scaled', 'Get everything out', 'Steps', 'Start again', 'Kept as typed', 'Checking the recipe…', 'This recipe was deleted', 'This recipe is gone', 'Last changed by',
];

// The files of the meal plan: the screens, the routes, the client data and the actions.
function mealFiles(): string[] {
  return sourceFiles(APP).filter(file => {
    const path = relative(APP, file).split('\\').join('/');
    return path.startsWith('components/meals/')
      || /^routes\/(recipes[^/]*|plan)\.tsx$/.test(path)
      || MEAL_LIB.some(name => path === `lib/${name}.ts`)
      || /^hooks\/(useRecipeActions|usePlanActions)\.tsx$/.test(path);
  });
}

// The files of the money tracker: the screens, the routes, the client data and the actions.
function moneyFiles(): string[] {
  return sourceFiles(APP).filter(file => {
    const path = relative(APP, file).split('\\').join('/');
    return path.startsWith('components/money/')
      || /^routes\/money[^/]*\.tsx$/.test(path)
      || MONEY_LIB.some(name => path === `lib/${name}.ts`)
      || path === 'hooks/useMoneyActions.tsx';
  });
}

// The files of the shared calendar: the screens, the routes, the client data and the actions.
function projectFiles(): string[] {
  return sourceFiles(APP).filter(file => {
    const path = relative(APP, file).split('\\').join('/');
    return /^lib\/project[A-Za-z]*\.ts$/.test(path) || path === 'lib/projects.ts' || path.startsWith('components/projects/')
      || /^routes\/plan\.projects\./.test(path) || path === 'hooks/useProjectActions.tsx';
  });
}

// The files of the guides: the content, the two pages and their components.
function guideFiles(): string[] {
  return sourceFiles(APP).filter(file => {
    const path = relative(APP, file).split('\\').join('/');
    return path === 'lib/guideContent.ts' || path === 'routes/guide.tsx' || path === 'routes/help.tsx' || path.startsWith('components/guide/');
  });
}

function calendarFiles(): string[] {
  // The timeline's own words ("Busy", "Due: ", "Dinner: ") are made in shared code, so it is read with the app's files.
  return [TIMELINE_WORDS, ...sourceFiles(APP)].filter(file => {
    if (file === TIMELINE_WORDS) return true;
    const path = relative(APP, file).split('\\').join('/');
    return path.startsWith('components/calendar/')
      || /^routes\/plan\.calendar\.tsx$/.test(path)
      || CALENDAR_LIB.some(name => path === `lib/${name}.ts`)
      || path === 'hooks/useCalendarActions.tsx'
      || path === 'hooks/useFeedActions.ts';
  });
}

describe('wording', () => {
  it('finds the words it is looking for, as whole words only', () => {
    const found = (text: string): boolean => readableText(text).some(line => BANNED.test(line));
    expect(found(`const a = 'This is overdue';`)).toBe(true);
    expect(found('<p>You missed it</p>')).toBe(true);
    expect(found(`const a = "Keep your streak";`)).toBe(true);
    expect(found(`const a = 'Later';`)).toBe(false);
    expect(found(`const a = 'template';`)).toBe(false);
    expect(found(`// overdue is banned\nconst a = 1;`)).toBe(false);
  });

  it('keeps the shaming words out of everything a person can read', () => {
    const hits = sourceFiles(APP).flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => BANNED.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('finds the files of the meal plan, and not others', () => {
    const files = mealFiles().map(file => relative(APP, file).split('\\').join('/'));
    expect(files).toEqual(expect.arrayContaining([
      'components/meals/CookingView.tsx', 'routes/recipes._index.tsx', 'routes/recipes.$id.tsx', 'routes/plan.tsx', 'lib/plan.ts', 'lib/reviewState.ts', 'hooks/usePlanActions.tsx',
    ]));
    expect(files).not.toContain('components/authentication/LocalAuthForm.tsx');
  });

  it('keeps forgot, skipped, incomplete, missing and unplanned out of the meal plan', () => {
    const found = (text: string): boolean => readableText(text).some(line => BANNED_PHASE_2.test(line));
    expect(found(`const a = 'A missing recipe';`)).toBe(true);
    expect(found('<p>You forgot dinner</p>')).toBe(true);
    expect(found(`const a = 'Unplanned';`)).toBe(true);
    expect(found(`// missing is fine in a comment\nconst a = 1;`)).toBe(false);
    const hits = mealFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => BANNED_PHASE_2.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('uses every fixed phrase of the meal plan in at least one file', () => {
    const text = mealFiles().flatMap(file => readableText(readFileSync(file, 'utf8')));
    const absent = FIXED_PHRASES.filter(phrase => !text.some(line => line.includes(phrase)));
    expect(absent).toEqual([]);
  });

  it('finds the files of the money tracker, and not others', () => {
    const files = moneyFiles().map(file => relative(APP, file).split('\\').join('/'));
    expect(files).toEqual(expect.arrayContaining([
      'components/money/TotalCard.tsx', 'components/money/WaitingList.tsx', 'components/money/LoanList.tsx', 'components/money/EntryList.tsx', 'components/money/EntryRow.tsx',
      'components/money/AddSheet.tsx', 'components/money/EntryDetail.tsx', 'routes/money._index.tsx', 'routes/money.$id.tsx', 'lib/money.ts', 'lib/moneyOverlay.ts',
      'lib/moneyForm.ts', 'lib/moneyText.ts', 'lib/moneyKeys.ts', 'hooks/useMoneyActions.tsx',
    ]));
    expect(files).not.toContain('components/meals/CookingView.tsx');
  });

  it('keeps owe, debt, unpaid and behind out of the money tracker', () => {
    const found = (text: string): boolean => readableText(text).some(line => BANNED_PHASE_3.test(line));
    expect(found(`const a = 'Alex owes Sam';`)).toBe(true);
    expect(found('<p>Your debt</p>')).toBe(true);
    expect(found(`const a = "unpaid";`)).toBe(true);
    expect(found(`const a = 'You are behind';`)).toBe(true);
    expect(found(`const a = 'Owen';`)).toBe(false);
    expect(found(`// owed is banned in comments too, but this test reads only what is shown\nconst a = 1;`)).toBe(false);
    const hits = moneyFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => BANNED_PHASE_3.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('keeps forgot, skipped, incomplete, missing and unplanned out of the money tracker', () => {
    const hits = moneyFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => BANNED_PHASE_2.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('keeps every banned word out of the comments of the money files too', () => {
    const everything = new RegExp(`${BANNED.source}|${BANNED_PHASE_2.source}|${BANNED_PHASE_3.source}`, 'i');
    const hits = moneyFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').filter(line => everything.test(line)).map(line => `${relative(APP, file)}: ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });

  it('uses every fixed phrase of the money wording table in at least one file', () => {
    const text = moneyFiles().flatMap(file => readableText(readFileSync(file, 'utf8')));
    const absent = MONEY_PHRASES.filter(phrase => !text.some(line => line.includes(phrase)));
    expect(absent).toEqual([]);
  });

  it('uses no red in the money files', () => {
    const hits = moneyFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').filter(line => /\b(red|crimson|#f00|#ff0000|c="red"|color="red")\b|color=["']red/i.test(line)).map(line => `${relative(APP, file)}: ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });
});

describe('wording: the calendar', () => {
  it('finds the files of the calendar, and not others', () => {
    const files = calendarFiles().map(file => relative(APP, file).split('\\').join('/'));
    expect(files).toEqual(expect.arrayContaining([
      'components/calendar/DayView.tsx', 'components/calendar/WeekView.tsx', 'components/calendar/TimelineList.tsx', 'components/calendar/EventSheet.tsx',
      'components/calendar/EventDetail.tsx', 'components/calendar/NowAndNext.tsx', 'components/calendar/PlanSwitch.tsx', 'routes/plan.calendar.tsx', 'lib/calendar.ts',
      'lib/calendarForm.ts', 'lib/calendarKeys.ts', 'lib/calendarOverlay.ts', 'lib/calendarText.ts', 'hooks/useCalendarActions.tsx',
      'components/calendar/FeedsSheet.tsx', 'lib/imported.ts', 'hooks/useFeedActions.ts',
    ]));
    expect(files).not.toContain('components/money/AddSheet.tsx');
  });

  it('keeps failed, error, alert and warning out of what a person reads in the calendar', () => {
    const found = (text: string): boolean => readableText(text).some(line => SENTENCE.test(line) && BANNED_PHASE_4.test(line));
    expect(found(`const a = 'The sync failed';`)).toBe(true);
    expect(found('<p>An error happened</p>')).toBe(true);
    expect(found(`const status = 'error';`)).toBe(false);
    expect(found(`// failed is fine in a comment\nconst a = 1;`)).toBe(false);
    const hits = calendarFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => SENTENCE.test(line) && BANNED_PHASE_4.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('keeps forgot, skipped, incomplete, missing and unplanned out of the calendar', () => {
    const hits = calendarFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => BANNED_PHASE_2.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('keeps the words of the first test out of the calendar files\' comments too', () => {
    const hits = calendarFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').filter(line => BANNED.test(line)).map(line => `${relative(APP, file)}: ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });

  it('uses every fixed phrase of the calendar wording table in at least one file', () => {
    const text = calendarFiles().flatMap(file => readableText(readFileSync(file, 'utf8')));
    const absent = CALENDAR_PHRASES.filter(phrase => !text.some(line => line.includes(phrase)));
    expect(absent).toEqual([]);
  });

  it('uses no red in the calendar files', () => {
    const hits = calendarFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').filter(line => /\b(red|crimson|#f00|#ff0000|c="red"|color="red")\b|color=["']red/i.test(line)).map(line => `${relative(APP, file)}: ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });
});


describe('wording: projects', () => {
  it('finds the files of the projects feature, and not others', () => {
    const files = projectFiles().map(file => relative(APP, file).split('\\').join('/'));
    expect(files).toEqual(expect.arrayContaining([
      'lib/projectText.ts', 'lib/projectKeys.ts', 'lib/projectOverlay.ts', 'lib/projectNotices.ts', 'lib/projectForm.ts', 'lib/projectLookup.ts', 'lib/projects.ts',
      'components/projects/ProjectPage.tsx', 'components/projects/StepRow.tsx', 'routes/plan.projects._index.tsx', 'routes/plan.projects.$id.tsx', 'hooks/useProjectActions.tsx',
    ]));
    expect(files).not.toContain('components/money/AddSheet.tsx');
  });

  it('keeps the phase 5 words out of what a person reads, and the phase 4 ones too', () => {
    const banned = (line: string): boolean => BANNED_PHASE_5.test(line) || (SENTENCE.test(line) && BANNED_PHASE_4.test(line));
    expect(readableText(`const a = 'Your plan is behind schedule';`).some(banned)).toBe(true);
    const hits = projectFiles().flatMap(file => readableText(readFileSync(file, 'utf8')).filter(banned).map(line => `${relative(APP, file)}: ${line}`));
    expect(hits).toEqual([]);
  });

  it('keeps the earlier phases\' words out of the projects files too', () => {
    const banned = (line: string): boolean => BANNED.test(line) || BANNED_PHASE_2.test(line);
    const hits = projectFiles().flatMap(file => readableText(readFileSync(file, 'utf8')).filter(banned).map(line => `${relative(APP, file)}: ${line}`));
    expect(hits).toEqual([]);
  });

  it('uses every fixed phrase of the projects wording table in at least one file', () => {
    const text = projectFiles().flatMap(file => readableText(readFileSync(file, 'utf8')));
    expect(PROJECT_PHRASES.filter(phrase => !text.some(line => line.includes(phrase)))).toEqual([]);
  });

  it('keeps verdicts and settling up out of the cost files, which also pass the phase 3 list', () => {
    const costFiles = projectFiles().filter(file => /(CostsSection|projectText)\.tsx?$/.test(file));
    expect(costFiles.map(file => relative(APP, file).split('\\').join('/')).sort()).toEqual(['components/projects/CostsSection.tsx', 'lib/projectText.ts']);
    expect(readableText(`const a = 'You are over budget';`).some(line => COST_VERDICT.test(line))).toBe(true);
    const hits = costFiles.flatMap(file =>
      readableText(readFileSync(file, 'utf8')).filter(line => COST_VERDICT.test(line) || BANNED_PHASE_3.test(line)).map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('uses no red in the projects files', () => {
    const hits = projectFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').filter(line => /\b(red|crimson|#f00|#ff0000|c="red"|color="red")\b|color=["']red/i.test(line)).map(line => `${relative(APP, file)}: ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });

  it('finds the files of the guides', () => {
    const files = guideFiles().map(file => relative(APP, file).split('\\').join('/'));
    expect(files).toEqual(expect.arrayContaining(['lib/guideContent.ts', 'routes/guide.tsx', 'routes/help.tsx']));
    expect(files.some(file => file.startsWith('components/guide/'))).toBe(true);
  });

  it('keeps every phase\'s banned words out of the guide text, including text across lines', () => {
    const hits = guideFiles().flatMap(file =>
      readableText(readFileSync(file, 'utf8'), { multiline: true })
        .filter(line => BANNED.test(line) || BANNED_PHASE_2.test(line) || BANNED_PHASE_3.test(line) || BANNED_PHASE_5.test(line) || COST_VERDICT.test(line)
          || (SENTENCE.test(line) && BANNED_PHASE_4.test(line)))
        .map(line => `${relative(APP, file)}: ${line}`),
    );
    expect(hits).toEqual([]);
  });

  it('reads guide text that runs across lines', () => {
    const text = readableText('const a = `You are\nbehind`;', { multiline: true });
    expect(text.some(line => BANNED_PHASE_3.test(line))).toBe(true);
  });
});
