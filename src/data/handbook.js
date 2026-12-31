// THE HANDBOOK: short lessons that end when you use the feature, not when you read about it (Quests → Handbook, and one at
// a time in the quest strip). A lesson: title, what it is (1-2 short sentences), the task, how many times (n), the level it is
// offered from (lvl; doing it earlier still counts), its coin (pay, in copper), and had(P, S, a): what a save already proves,
// so players who know the game don't start at zero (those pay nothing). Optional: cls (only these classes), quiet (in the
// Handbook, never in the strip: it waits on luck, on a group, or on a choice that is yours), can(P, S) (in the strip only while
// it can be done), since (the version that brought it, like '10.21': New until the player opens it).
// game.js counts them (G.lessonDo); ui.js has each one's "Show me"; test/handbook.test.js does every one of them for real.
// Done lessons are account-wide (G.account().handbook).
// ADDING A FEATURE: 1. a line here, with since; 2. G.lessonDo('id') where the action succeeds; 3. its "Show me" in ui.js
// (lessonShow); 4. a line in DO in test/handbook.test.js that really does it. Any number fits: seven lessons and twelve chapters
// to a page. The tests stop a new screen that has no lesson, a lesson without since, and one that can't be finished.
(function (root) {
  const D = root.D, some = (o) => Object.keys(o || {}).length > 0;
  const cleared = (P, test) => Object.keys(P.codex || {}).some((k) => P.codex[k].clears && D.ACTIVITIES[k] && test(D.ACTIVITIES[k], P.codex[k]));
  const HEAL = ['priest', 'paladin', 'druid', 'shaman', 'bard'];
  D.HANDBOOK = [
    { id: 'first', name: 'First steps', icon: 'sword', lessons: [
      { id: 'fight', name: 'Win a fight', lvl: 1, pay: 50, text: 'Enemies are in the list under the world. Tap one to attack it.', task: 'Defeat an enemy', had: (P) => P.level >= 5 },
      { id: 'ability', name: 'Use your abilities', lvl: 1, pay: 50, n: 3, text: 'Your abilities are on the bar at the bottom. Hold one to read what it does.', task: 'Use abilities in a fight', had: (P) => P.level >= 5 },
      { id: 'quest_take', name: 'Take a quest', lvl: 1, pay: 50, text: 'People with a yellow ! have quests. A ! on a red crest is the main story.', task: 'Accept a quest', had: (P) => some(P.quests) || some(P.done) },
      { id: 'quest_done', name: 'Finish a quest', lvl: 1, pay: 50, text: 'Enemies you need are marked in the list. When it is done, go back to the person with a ?.', task: 'Hand in a quest', had: (P) => some(P.done) },
      { id: 'equip', name: 'Wear new gear', lvl: 1, pay: 50, text: 'Quests and enemies give gear. Tap an item in your bags to compare it and equip it.', task: 'Equip an item', had: (P) => P.level >= 10 },
    ] },
    { id: 'town', name: 'Town', icon: 'bread', lessons: [
      { id: 'sell', name: 'Sell to a vendor', lvl: 2, pay: 50, text: 'Vendors buy what you don\'t need. Grey items are only for selling.', task: 'Sell an item', had: (P) => P.level >= 10 },
      { id: 'buy', name: 'Buy from a vendor', lvl: 2, pay: 50, text: 'Food and drink restore health and mana faster between fights.', task: 'Buy an item', had: (P) => P.level >= 10 },
      { id: 'travel', name: 'Take a road', lvl: 3, pay: 50, text: 'Travel, on the world picture, lists the roads out and how long each takes. You can craft and chat on the way.', task: 'Reach a new place', had: (P) => Object.keys(P.visited || {}).length >= 3 },
      { id: 'waystone', name: 'Use your Waystone', lvl: 5, pay: 100, text: 'It takes you home from anywhere, once every 15 minutes. Find it in Travel.', task: 'Go home with it', had: (P) => !!P.hearthAt },
      { id: 'repair', name: 'Repair your gear', lvl: 10, pay: 100, text: 'Gear wears down each time you die, and broken gear gives nothing. Any vendor repairs it.', task: 'Repair at a vendor', can: () => root.G.repairAllCost() > 0, had: () => false },
    ] },
    { id: 'trade', name: 'Bank and trade', icon: 'coin', lessons: [
      { id: 'bank', name: 'Use the bank', lvl: 8, pay: 100, text: 'The bank keeps items safe and frees space in your bags. Bankers stand in the big cities.', task: 'Put an item in the bank', had: (P) => (P.bank || []).length > 0 },
      { id: 'abank', name: 'Share between characters', lvl: 10, pay: 100, text: 'The Account tab at a banker is one bank for all your characters.', task: 'Put an item in the account bank', quiet: true, had: (P, S, a) => !!(a.bank && some(a.bank.items)) },
      { id: 'auction', name: 'Use the Auction House', lvl: 10, pay: 100, text: 'Buy from other players, or post your own items for them to buy.', task: 'Buy or post an item', had: (P, S) => !!(S.ah && (S.ah.mine || []).length) },
      { id: 'mail', name: 'Read your mail', lvl: 10, pay: 100, text: 'Auction results and full-bag rewards arrive by mail. The letter is at the top right.', task: 'Open a letter', can: () => root.G.mailUnread() > 0, had: () => false },
      { id: 'lock', name: 'Lock an item', lvl: 10, pay: 100, text: 'A locked item can\'t be sold or thrown away by mistake.', task: 'Lock an item in your bags', quiet: true, had: (P) => Object.values(P.equip || {}).some((i) => i && i.lock) || (P.bags || []).some((b) => b.item.lock) },
    ] },
    { id: 'you', name: 'Your character', icon: 'chest_mail', lessons: [
      { id: 'pull', name: 'Fight a group', lvl: 5, pay: 100, since: '10.20', text: 'Pull takes up to 5 of a kind at once. +1 in a fight adds one more. Each is weaker and gives less XP.', task: 'Fight 2 or more with Pull or +1', had: () => false },
      { id: 'potion', name: 'Drink a potion', lvl: 5, pay: 100, text: 'A potion restores health or mana at once. Alchemists make them; the Auction House sells them.', task: 'Drink a potion', can: () => !!root.G.potionNext(), had: () => false },
      { id: 'pet', name: 'Call a pet', lvl: 10, pay: 100, cls: ['hunter', 'warlock'], text: 'Hunters tame a beast they meet. Warlocks summon a demon. It fights beside you.', task: 'Tame or summon a pet', had: (P) => !!P.pet },
      { id: 'talent', name: 'Spend a talent point', lvl: 10, pay: 100, text: 'You get a talent point every level from 10. Talents make your abilities stronger.', task: 'Learn a talent', had: (P) => some(P.talents) },
      { id: 'bar', name: 'Arrange your action bar', lvl: 12, pay: 100, quiet: true, text: 'A fight shows the first two rows. Put what you use most there.', task: 'Move a button', had: (P) => !!P.barOrder },
      { id: 'rehearse', name: 'Finish the Rehearsal', lvl: 4, pay: 100, cls: ['bard'], text: 'A practice target that never hits back. It teaches songs, verses and the Finale step by step.', task: 'Finish the Rehearsal', had: (P) => !!P.rehearsed },
      { id: 'glow', name: 'Follow the glow', lvl: 34, pay: 500, quiet: true, text: 'Some hits light up an ability for a few seconds: free, instant or ready at once.', task: 'Use an ability while it glows', had: () => false },
    ] },
    { id: 'world', name: 'Out in the world', icon: 'hearthstone', lessons: [
      { id: 'party', name: 'Join up with a player', lvl: 5, pay: 100, text: 'Tap players here to see who is near, and invite someone your level. They fight beside you, and may come along when you travel.', task: 'Form a party', had: () => false },
      { id: 'route', name: 'Travel by map', lvl: 6, pay: 100, text: 'Pick any place on the map and Go takes every road there for you, even while you look away.', task: 'Go to a place 2 or more stops away', had: (P) => P.level >= 20 },
      { id: 'bounty', name: 'Take a bounty', lvl: 6, pay: 100, text: 'Bounty Boards stand in towns with an inn. New bounties come every day.', task: 'Accept a bounty', had: (P) => some(P.bounty) },
      { id: 'bounty_done', name: 'Hand in a bounty', lvl: 6, pay: 100, text: 'Hunt what it names, then hand it in at a Bounty Board.', task: 'Finish a bounty', can: (P) => some(P.bounty), had: (P) => Object.values(P.bounty || {}).some((b) => b.done) },
      { id: 'guild', name: 'Join a guild', lvl: 10, pay: 100, text: 'Guildmates chat, run dungeons with you and give perks as your standing grows.', task: 'Get into any guild', had: (P) => P.guild != null && P.guild >= 0 },
      { id: 'request', name: 'Answer a request', lvl: 10, pay: 100, quiet: true, text: 'Chat messages marked ▸ are real requests: help, trades and duels. Tap one to answer.', task: 'Accept a request in chat', had: () => false },
      { id: 'mount', name: 'Ride a mount', lvl: 40, pay: 500, text: 'Stablemasters teach Riding and sell mounts. Every road gets shorter.', task: 'Buy a mount', had: (P) => (P.mounts || []).length > 0 },
    ] },
    { id: 'craft', name: 'Professions', icon: 'prof_blacksmithing', lessons: [
      { id: 'prof', name: 'Learn a profession', lvl: 5, pay: 100, text: 'A profession trainer teaches 2 main professions, plus Cooking and Fishing.', task: 'Learn any profession', had: (P) => some(P.prof) },
      { id: 'gather', name: 'Gather', lvl: 5, pay: 100, text: 'Ore needs Mining and herbs need Herbalism. Tap them in the world.', task: 'Gather ore or herbs', can: (P) => !!(P.prof && (P.prof.mining || P.prof.herbalism)), had: (P) => ['mining', 'herbalism'].some((k) => ((P.prof || {})[k] || {}).skill > 1) },
      { id: 'craft', name: 'Craft an item', lvl: 5, pay: 100, text: 'Pick a recipe, then how many. A trainer teaches more as your skill grows.', task: 'Craft an item', can: (P) => ['blacksmithing', 'alchemy', 'leatherworking', 'tailoring'].some((k) => (P.prof || {})[k]), had: (P, S) => ((S.stats || {}).crafted || 0) > 0 },
      { id: 'cook', name: 'Cook a meal', lvl: 5, pay: 100, text: 'Stop the needle in the gold zone for a Perfect batch. Meals make you stronger for a while.', task: 'Cook something', can: (P) => !!(P.prof || {}).cooking, had: (P) => ((P.prof || {}).cooking || {}).skill > 1 },
      { id: 'fish', name: 'Catch a fish', lvl: 5, pay: 100, text: 'Cast where there is water and tap when it bites. Hold to reel in the big ones.', task: 'Catch a fish', can: (P) => !!(P.prof || {}).fishing, had: (P) => ((P.prof || {}).fishing || {}).skill > 1 },
    ] },
    { id: 'group', name: 'Dungeons', icon: 'shield_block', lessons: [
      { id: 'dungeon', name: 'Clear a dungeon', lvl: 17, pay: 300, text: 'Queue in the group finder from the dungeon\'s zone. It fills your group of 5.', task: 'Finish a dungeon', had: (P) => cleared(P, (A) => A.dungeon) },
      { id: 'redbar', name: 'Answer a red bar', lvl: 17, pay: 300, quiet: true, text: 'A red bar is a big attack on its way. Step Back, a defensive or an interrupt stops it: the bar says which.', task: 'Answer one in time', had: () => false },
      { id: 'heal', name: 'Heal your group', lvl: 17, pay: 300, quiet: true, cls: HEAL, text: 'Tap a member\'s box and your heals go to them. Tap it again to heal yourself.', task: 'Pick a heal target', had: () => false },
      { id: 'roll', name: 'Roll for loot', lvl: 17, pay: 300, quiet: true, text: 'Need if you will use it, Greed if you would sell it, Pass to leave it to others.', task: 'Choose on a drop', had: (P) => cleared(P, (A) => A.dungeon) },
      { id: 'pace', name: 'Set the pace', lvl: 17, pay: 300, quiet: true, text: 'Tap Pace between pulls. Careful rests more, Fast pulls sooner and risks extra enemies.', task: 'Choose a pace in a run', had: () => false },
      { id: 'roulette', name: 'Spin the Roulette', lvl: 20, pay: 300, text: 'Once a day: a random dungeon from anywhere, with extra rewards at the end.', task: 'Start a Dungeon Roulette', had: () => false },
      { id: 'help', name: 'Help another group', lvl: 25, pay: 300, quiet: true, text: 'Help Wanted lists groups short of a player. They summon you, and pay Mentor Marks.', task: 'Join a Help Wanted group', had: () => false },
    ] },
    { id: 'pvp', name: 'Player fights', icon: 'battle_shout', lessons: [
      { id: 'duel', name: 'Duel a player', lvl: 5, pay: 100, quiet: true, text: 'Tap a player near you and challenge them. Nobody dies, and you can bet gold on it.', task: 'Finish a duel', had: () => false },
      { id: 'war', name: 'Turn on War Mode', lvl: 10, pay: 100, quiet: true, text: 'Enemy players may attack you. You get +10% experience and gold, and Honor for each one you beat.', task: 'Turn it on', had: (P, S) => !!(S.flags || {}).warMode },
      { id: 'bg', name: 'Fight for the banners', lvl: 15, pay: 300, text: 'A battleground is 5 against 5. Send your group and the pair to the banners each round.', task: 'Finish a battleground', had: (P) => ((P.pvp || {}).bgPlayed || 0) > 0 },
      { id: 'brawl', name: 'Enter the Brawl', lvl: 35, pay: 500, quiet: true, text: 'Every 3 hours, 8 fighters meet in the arena: three rounds, one against one.', task: 'Fight one round', had: (P) => some(P.brawl) },
    ] },
    { id: 'collect', name: 'Collections', icon: 'journal', lessons: [
      { id: 'lore', name: 'Read a lore page', lvl: 5, pay: 100, text: 'The Lore Journal keeps the story so far. Pages open as you play.', task: 'Read a page', had: () => false },
      { id: 'look', name: 'Change your look', lvl: 10, pay: 100, text: 'The wardrobe keeps the look of the gear you find, for all your characters.', task: 'Pick a look in the wardrobe', had: (P) => some(P.wardrobe) },
      { id: 'companion', name: 'Bring a companion', lvl: 10, pay: 100, quiet: true, text: 'Small friends that follow you and don\'t fight. Festivals give them.', task: 'Choose a companion', had: (P) => !!P.companion },
      { id: 'legend', name: 'Win over a Legend', lvl: 20, pay: 500, quiet: true, text: 'Legends are heroes with their own story. Finish it, and they join your groups at times.', task: 'Finish a Legend\'s story', had: () => Object.keys(D.LEGENDS || {}).some(root.G.legendUnlocked) },
      { id: 'title', name: 'Wear a title', lvl: 20, pay: 300, can: () => root.G.titlesForMe().some(root.G.titleUnlocked), text: 'Titles show after your name. Dungeons, raids and deeds earn them.', task: 'Choose a title', had: (P) => !!P.title },
    ] },
    { id: 'cap', name: 'Level 60', icon: 'seal_command', lessons: [
      { id: 'week', name: 'Check This week', lvl: 60, pay: 2000, text: 'This week lists what is on and what still pays today, each with a Go.', task: 'Open a row in This week, then tap Go', had: () => false },
      { id: 'trial', name: 'Run a Trial', lvl: 60, pay: 2000, text: 'Trials are dungeons against the clock. Finish in time and the next level opens.', task: 'Finish a Trial', had: (P) => some((P.trials || {}).best) },
      { id: 'upgrade', name: 'Upgrade your gear', lvl: 60, pay: 2000, text: 'Mentor Marks raise an item\'s Item Power. Tap the item, then Upgrade.', task: 'Upgrade an item', had: (P) => Object.values(P.equip || {}).some((i) => i && i.pw) },
      { id: 'marks', name: 'Spend Mentor Marks', lvl: 60, pay: 2000, text: 'The Mentor Quartermaster sells heirlooms, looks and mounts for all your characters.', task: 'Buy something with Marks', had: (P, S, a) => (a.heirlooms || []).length > 0 },
      { id: 'raid', name: 'Clear a raid', lvl: 60, pay: 5000, text: 'Raids take 10 players and drop the best gear. The group finder fills them.', task: 'Finish a raid', had: (P) => cleared(P, (A) => (A.size || 5) > 5) },
      { id: 'hard', name: 'Try Hard', lvl: 60, pay: 5000, quiet: true, text: 'One Normal clear at level 60 opens Hard: tougher bosses, stronger gear.', task: 'Finish a run on Hard', had: (P) => cleared(P, (A, c) => c.hard) },
    ] },
    { id: 'goals', name: 'Long goals', icon: 'trialsworn_hourglass', lessons: [
      { id: 'reforge', name: 'Reforge an item', lvl: 60, pay: 2000, quiet: true, text: 'Marks reroll the stats or the effect of a strong item. You may keep the old one.', task: 'Use Reforge once', had: () => false },
      { id: 'renown', name: 'Raise your Renown', lvl: 60, pay: 2000, quiet: true, text: 'A rank for your whole account, for Marks and gold. Each one brings a dye.', task: 'Buy a Renown rank', had: (P, S, a) => (a.renown || 0) > 0 },
      { id: 'trophy', name: 'Take a trophy', lvl: 60, pay: 2000, quiet: true, text: 'Level-60 rare creatures and world bosses each leave one, the first time you beat them.', task: 'Take any trophy', had: (P, S, a) => some(a.trophies) },
      { id: 'finest', name: 'Find a Finest piece', lvl: 60, pay: 2000, quiet: true, text: 'Season\'s Finest is the best gear for your role, hidden across the world. Hints say where.', task: 'Find one piece', had: () => false },
    ] },
  ];
  D.LESSON = {};
  for (const c of D.HANDBOOK) for (const l of c.lessons) D.LESSON[l.id] = l;
  D.TITLES.push({ id: 'handbook', name: '%s the Learned', need: { handbook: true }, how: 'Do every lesson in the Handbook that is not marked Optional' });
})(typeof window !== 'undefined' ? window : globalThis);
