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
    // Featured Dungeons needs no entry here since 5 December: G.weekBanners adds it every week (G.FD_WEEKLY)
  ];
})(typeof window !== 'undefined' ? window : globalThis);
