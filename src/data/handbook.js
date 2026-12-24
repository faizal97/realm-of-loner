// THE HANDBOOK: short lessons that end when you use the feature, not when you read about it (Quests → Handbook, and one at
// a time in the quest strip). A lesson: title, what it is (1-2 short sentences), the task, how many times (n), the level it is
// offered from (lvl; doing it earlier still counts), its coin (copper), and had(P, S): what a save already proves, so players
// who know the game don't start at zero (those pay nothing). game.js counts them (G.lessonDo); ui.js has each one's "Show me".
// Done lessons are account-wide (G.account().handbook). A new lesson = one line here, a G.lessonDo call, and a "Show me".
(function (root) {
  const D = root.D;
  D.HANDBOOK = [
    { id: 'first', name: 'First steps', lessons: [
      { id: 'fight', name: 'Win a fight', lvl: 1, pay: 50, text: 'Enemies are in the list under the world. Tap one to attack it.', task: 'Defeat an enemy', had: (P) => P.level >= 5 },
      { id: 'ability', name: 'Use your abilities', lvl: 1, pay: 50, n: 3, text: 'Your abilities are on the bar at the bottom. Hold one to read what it does.', task: 'Use abilities in a fight', had: (P) => P.level >= 5 },
      { id: 'quest_take', name: 'Take a quest', lvl: 1, pay: 50, text: 'People with a yellow ! have quests. A ! on a red crest is the main story.', task: 'Accept a quest', had: (P) => Object.keys(P.quests || {}).length + Object.keys(P.done || {}).length > 0 },
      { id: 'quest_done', name: 'Finish a quest', lvl: 1, pay: 50, text: 'Enemies you need are marked in the list. When it is done, go back to the person with a ?.', task: 'Hand in a quest', had: (P) => Object.keys(P.done || {}).length > 0 },
      { id: 'equip', name: 'Wear new gear', lvl: 1, pay: 50, text: 'Quests and enemies give gear. Tap an item in your bags to compare it and equip it.', task: 'Equip an item', had: (P) => P.level >= 10 },
    ] },
    { id: 'town', name: 'Town', lessons: [
      { id: 'sell', name: 'Sell to a vendor', lvl: 2, pay: 50, text: 'Vendors buy what you don\'t need. Grey items are only for selling.', task: 'Sell an item', had: (P) => P.level >= 10 },
      { id: 'buy', name: 'Buy from a vendor', lvl: 2, pay: 50, text: 'Food and drink restore health and mana faster between fights.', task: 'Buy an item', had: (P) => P.level >= 10 },
      { id: 'travel', name: 'Take a road', lvl: 3, pay: 50, text: 'Travel, on the world picture, lists the roads out and how long each takes.', task: 'Reach a new place', had: (P) => Object.keys(P.visited || {}).length >= 3 },
      { id: 'waystone', name: 'Use your Waystone', lvl: 5, pay: 100, text: 'It takes you home from anywhere, once every 15 minutes. Find it in Travel.', task: 'Go home with it', had: (P) => !!P.hearthAt },
      { id: 'bank', name: 'Use the bank', lvl: 8, pay: 100, text: 'The bank keeps items safe and frees space in your bags. Bankers stand in the big cities.', task: 'Put an item in the bank', had: (P) => (P.bank || []).length > 0 },
      { id: 'auction', name: 'Use the Auction House', lvl: 10, pay: 100, text: 'Buy from other players, or post your own items for them to buy.', task: 'Buy or post an item', had: (P, S) => !!(S.ah && (S.ah.mine || []).length) },
    ] },
  ];
  D.LESSON = {};
  for (const c of D.HANDBOOK) for (const l of c.lessons) D.LESSON[l.id] = l;
})(typeof window !== 'undefined' ? window : globalThis);
