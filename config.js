// Central configuration. Edit freely; run `node scripts/budget.js` after changing tiers or the schedule.

export const CONFIG = {
  year: 2026,
  month: 12,          // December
  firstDay: 1,
  lastDay: 25,
  timeZone: 'Europe/Zurich',

  // All money is in rappen (integers). 100 rappen = CHF 1.00.
  hintCostRappen: 20,
  workOutHintRappen: 5,       // the cheaper "Which cell can I work out now?" hint (Yakazu, Astrogrid)
  expectedHintsPerDay: 0.3,   // used by the budget script only

  tiers: {
    'very-easy': { label: 'Very easy', rappen: 50 },
    'easy':      { label: 'Easy',      rappen: 100 },
    'medium':    { label: 'Medium',    rappen: 150 },
    'hard':      { label: 'Hard',      rappen: 200 },
    'very-hard': { label: 'Very hard', rappen: 300 },
    'finale':    { label: 'Finale',    rappen: 500 },
  },

  // Default tier per day. A day's content file may override it with "tier".
  schedule: {
    1: 'very-easy',  2: 'easy',       3: 'medium',     4: 'very-easy',  5: 'medium',
    6: 'hard',       7: 'easy',       8: 'very-hard',  9: 'medium',     10: 'easy',
    11: 'hard',      12: 'medium',    13: 'medium',    14: 'easy',      15: 'medium',
    16: 'very-hard', 17: 'medium',    18: 'hard',      19: 'very-hard', 20: 'hard',
    21: 'very-easy', 22: 'hard',      23: 'hard',      24: 'very-hard', 25: 'finale',
  },

  // Show the "credit window closes at midnight" notice this many minutes before midnight.
  closingNoticeMinutes: 15,

  // Cheeky pop-up shown when he leaves the app during an unsolved puzzle and comes back.
  // A random line and a random close button are picked (never the same line twice in a row). Edit freely.
  // Lines marked unsearchableOnly are skipped on puzzles whose content file says "searchable": true
  // (answers that can be looked up online, e.g. a trivia quiz).
  awayMessages: {
    minAwaySeconds: 15,
    lines: [
      'Welcome back. I hope you haven’t cheated…',
      { text: 'Back so soon? Funny, the answer isn’t on Google.', unsearchableOnly: true },
      'I’ll pretend I didn’t see you leave.',
      'Did you just phone a friend? This isn’t a game show.',
      'The chocolate noticed you were gone.',
      'Back from “research”, I see.',
      'Chocolate tastes better when it’s earned honestly.',
      'Welcome back, detective. All clues should come from here.',
      'Léa sees everything. Well, almost.',
      'Ah, there you are. The puzzle missed you.',
    ],
    buttons: [
      'I swear I didn’t cheat',
      'Cross my heart',
      'Pinky promise',
      'I would never!',
      'Scout’s honour',
      'My conscience is spotless',
      'Innocent until proven guilty',
      'I was just admiring the view',
    ],
  },

  // Headline of the "door opened" screen. A day's content file can set its own with "doneTitle";
  // otherwise one of these is used (always the same one for a given door). *Asterisks* mark the italic part.
  doneTitles: [
    'Beautifully *done.*',
    'You *sleighed* it.',
    'Elf-level *genius.*',
    'Santa is *impressed.*',
    'The elves are *jealous.*',
    'Smarter than *Rudolph.*',
    'Cracked it like a *walnut.*',
    'Merry *mastermind.*',
    'Well, look at *you.*',
    'Chocolate *well earned.*',
    'Nailed it, *naturally.*',
    'Ho ho *ho-ly* moly.',
  ],

  // Trusted time: the site's own Date header first, then this public API, then the device clock.
  timeApiUrl: 'https://timeapi.io/api/time/current/zone?timeZone=UTC',
  timeRequestTimeoutMs: 3000,
  timeResyncMinutes: 10,

  // SHA-256 of the preview secret. Change it with `node scripts/set-preview-secret.js`.
  previewSecretHash: '00560d37e5ded04799772cfb1ebbba88d379cf0e0f864ea571ea5472c564369e',

  // TEMPORARY, for building and testing together: every door opens, no countdown, and each
  // puzzle behaves as if it were its own day (credit and hints work). Progress is stored apart.
  // ⚠ Set to false before giving the calendar to him (validate.js reminds you).
  playground: false,
  playgroundStorageNamespace: 'advent2026:playground:v1',

  storageNamespace: 'advent2026:v1',
  previewStorageNamespace: 'advent2026:preview:v1',
};
