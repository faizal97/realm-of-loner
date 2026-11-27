// This week (#541): the banners behind the This week button, one per thing that's on. The game picks them by date
// (from/to, inclusive, in the player's own time), so swapping a week is only this file: add the new week's banners,
// and the old ones drop off on their own. Nothing changes mid-week.
//
// A banner:
//   id     unique, never reused (the "seen" mark is kept per id)
//   kind   'now' (on now), 'new' (added by an update), 'soon' (greyed, with a countdown to `at`)
//   from, to   'YYYY-MM-DD'; at: 'YYYY-MM-DD' for 'soon' (the day it arrives)
//   art    ['banner', key]: a finished banner from art/banners/banners.py (src/art_banners.js): a game scene behind,
//          figures in front and the feature's own logo. Never a bare scene. artHorde: the one the second faction sees.
//          The build stops while a banner's art is unused, or a banner ended more than 7 days ago: delete both.
//   'soon' with no `at` says "Coming soon": no date, so a feature that moves a week breaks no promise.
//   title, text   the banner's name and up to two short lines (the detail page shows all of text)
//   bonus  optional: this week's bonus while the banner is on ('featured_dungeons': G.featuredDungeons, ×1.5 run rewards)
//   steps  up to 5: { text, check, go }. check: [name, value] from G.WEEK_CHECKS (it ticks itself); go: a screen
//          from the ui's WEEK_GO (opens it). A step with neither is a tip. tools/validate.js checks both names.
// With no banner on, the sheet shows the festival that's on or what comes next, from D.EVENTS.
(function (root) {
  const D = root.D;
  D.WEEK = [
    // ---- the week of 28 November
    {
      id: 'featured_dungeons_2026_11_28', kind: 'now', from: '2026-11-28', to: '2026-12-04', bonus: 'featured_dungeons',
      art: ['banner', 'featured_dungeons'], artHorde: ['banner', 'featured_dungeons_h'],
      title: 'Featured Dungeons',
      text: [
        'A new set: one old dungeon for every level range. Speed and no-wipe rewards pay ×1.5 there, and your first clear of one this week pays a bonus.',
      ],
      steps: [
        { text: 'Clear a featured dungeon this week', check: ['featured_dungeon', 1], go: 'lfg:dungeon' },
      ],
    },
    {
      id: 'faire_soon_2026_11_28', kind: 'soon', from: '2026-11-28', to: '2026-12-04', /* no date until it is built */
      art: ['banner', 'faire'],
      title: 'The Faire',
      text: [
        "A week of games at every inn: Liar's dice against the realm's players, with tickets, prizes and new looks.",
      ],
      steps: [],
    },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
