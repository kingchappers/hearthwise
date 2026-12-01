// The text of the welcome guide and the Help page. Written once, shown both ways. Change a feature's wording or flow, change its section.

export interface Area {
  id: string;
  title: string;
  path: string;
  purpose: string;
  howTo: string[];
  example: string;
  needsTwo?: boolean;
}

export interface GeneralTip {
  id: string;
  title: string;
  lines: string[];
}

export const AREAS: Area[] = [
  {
    id: 'tasks',
    title: 'Chores and to-dos',
    path: '/',
    purpose: 'Chores and to-dos for the two of you. Add one, say who it is for, and tick it off when it is done.',
    howTo: [
      'Add a task with a title, and use "Who is it for?" to say whose it is.',
      'Give a repeating chore a repeat rule, so it comes back on its own.',
      'Use "Low energy" to pick something small on a slow day.',
    ],
    example: 'Bins go out every Tuesday: add it once, repeat weekly, and set it for whoever does it.',
  },
  {
    id: 'shopping',
    title: 'Shopping',
    path: '/shopping',
    purpose: 'One shared shopping list. Add things as you think of them and tick them off in the shop.',
    howTo: [
      'Type what you need under "What are you adding?" and add it.',
      'Tick things off as they go in the basket.',
      'Clear the ticked items when you are home.',
    ],
    example: 'One of you adds milk at breakfast, the other sees it on the way past the shop.',
  },
  {
    id: 'recipes',
    title: 'Recipes',
    path: '/recipes',
    purpose: 'Your household\'s recipes in one place. Scale them, and add the ingredients to the shopping list.',
    howTo: [
      'Choose "New recipe" and type the ingredients and steps, one per line.',
      'Change the servings and the amounts scale to match.',
      'Add the ingredients to the shopping list, and untick any you already have.',
    ],
    example: 'Save a pasta bake for four, then scale it to six when friends come over.',
  },
  {
    id: 'dinners',
    title: 'Dinners',
    path: '/plan',
    purpose: 'The dinner plan for the next few weeks. Put a recipe on a day, and see tonight\'s dinner on Today.',
    howTo: [
      'Pick a day and choose a recipe, or type a name like Takeaway.',
      'Add the week\'s dinners to the shopping list in one go.',
      'Look at Today to see what is for dinner tonight.',
    ],
    example: 'Plan Monday to Thursday on Sunday, then add the ingredients to the list.',
  },
  {
    id: 'money',
    title: 'Money',
    path: '/money',
    purpose: 'A shared record of costs and loans between the two of you. Each entry waits for the other person to agree.',
    howTo: [
      'Add a cost you are sharing, say what it was for, and choose the split.',
      'The other person agrees to it, or asks you to check it.',
      'Record a payment when someone pays back a loan.',
      'The total at the top shows when you are All square.',
    ],
    example: 'You pay for the plumber. Add it, split it evenly, and your partner agrees.',
    needsTwo: true,
  },
  {
    id: 'calendar',
    title: 'Calendar',
    path: '/plan/calendar',
    purpose: 'One calendar for events, calendars you link, tasks that are due and dinner. Private events show the other person only that you are busy.',
    howTo: [
      'Add an event with a title, a day and a time.',
      'Tick "Private" if only you should see the details.',
      'Link another calendar to see its events here. They are read-only.',
    ],
    example: 'Add a dentist visit as Private. Your partner sees that you are busy, not where.',
  },
  {
    id: 'projects',
    title: 'Projects',
    path: '/plan/projects',
    purpose: 'Bigger jobs in steps, with materials and a planned day. Take a step so the other person knows you are on it.',
    howTo: [
      'Add a project, then add its steps and materials.',
      'Use "Take this step" so the other person knows it is yours.',
      'Plan a day for it, and add the materials to the shopping list.',
    ],
    example: 'Painting the hall: steps for prep and two coats, paint on the list, Saturday planned.',
  },
];

export const GENERAL: GeneralTip[] = [
  {
    id: 'offline',
    title: 'Working without a signal',
    lines: [
      'The app opens with no signal, and your changes are kept on your phone.',
      'They are sent once you are back online. Nothing needs doing.',
    ],
  },
  {
    id: 'install',
    title: 'Putting it on your phone',
    lines: [
      'On an iPhone, open the app in Safari, choose Share, then Add to Home Screen.',
      'On Android, open the browser menu and choose Install app or Add to Home screen.',
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    lines: [
      'Nothing is sent unless you ask for it. You choose in Settings.',
      'On an iPhone, add the app to your Home Screen first, then turn notifications on.',
    ],
  },
  {
    id: 'deleted',
    title: 'Getting something back',
    lines: [
      'Deleted tasks, items and recipes are kept for a while.',
      'Open the Deleted page from Settings and restore what you want.',
    ],
  },
];

// The tips for the demo build: what the demo cannot do replaces what the full app does. The ids stay, so a link to a tip still opens it.
const DEMO_GENERAL: GeneralTip[] = [
  {
    id: 'offline',
    title: 'Working without a signal',
    lines: [
      'The demo runs in this page and is not saved. Reload it, or press "Reset demo", to start again.',
      'The full app opens with no signal and keeps your changes on your phone until you are back online.',
    ],
  },
  {
    id: 'install',
    title: 'Putting it on your phone',
    lines: ['The demo cannot be installed. The full app can be put on your phone from the browser menu.'],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    lines: ['Notifications need a real account. In the full app, nothing is sent unless you turn it on in Settings.'],
  },
  GENERAL.find(item => item.id === 'deleted') as GeneralTip,
];

export const generalFor = (demo: boolean): GeneralTip[] => (demo ? DEMO_GENERAL : GENERAL);

export const WELCOME_LINES: string[] = AREAS.map(area => area.purpose);

export function helpLink(id: string): string {
  return `/help#${id}`;
}
