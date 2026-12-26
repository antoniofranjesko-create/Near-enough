// NEAR ENOUGH: every number a playtest might change lives here.
'use strict';
module.exports = {
  minPlayers: 2, maxPlayers: 12,
  mode: 'points',        // 'points' or 'betting'; chosen in the lobby
  // points mode: what each place scores, by number of players. About the top two thirds score, and last place never does
  points: {
    2: [3], 3: [4, 2], 4: [5, 3, 1], 5: [6, 4, 2, 1], 6: [6, 4, 2, 1], 7: [7, 5, 3, 2, 1], 8: [8, 6, 4, 3, 2, 1], 9: [8, 6, 4, 3, 2, 1],
    10: [9, 7, 5, 4, 3, 2, 1], 11: [10, 8, 6, 5, 4, 3, 2, 1], 12: [10, 8, 6, 5, 4, 3, 2, 1],
  },
  lastRoundTimes: 2,     // points mode: the last round is worth this many times as much
  lateBlindTimes: 1,     // betting mode: blinds in the last two rounds are this many times as big
  // Lifelines, once each per game: an extra big or small card, the next move, or a look at a rival. Not in betting mode, the daily puzzles or infinite mode.
  lifelines: { points: ['big', 'small', 'hint', 'peek'], climb: ['big', 'small', 'hint'] }, peekSeconds: 10,
  minRounds: 3, maxRounds: 12,   // the host picks in the lobby
  rounds: 6, startingChips: 10,
  // two decks, [value, copies per suit]: 48 small cards and 16 big ones. A deck too small for the table is doubled (big cards, from 9 players)
  small: [[1, 1], [2, 2], [3, 3], [4, 3], [5, 3]],
  big: [[10, 2], [20, 1], [30, 1]],
  dealOrder: ['small', 'small', 'big', 'big', 'small'], // so every hand is 2 big and 3 small
  suits: ['S', 'H', 'D', 'C'],
  firstDeal: 3, secondDeal: 2,
  minCards: 1, maxCards: 5,
  targetMin: 1, targetMax: 555,
  solveSeconds: 90,
  maxBets: [3, 5, 10, 0], maxBet: 0, // most a player can put in per betting round, blind not included; 0 = no limit
  introSeconds: 45,      // time to read the mystery card; ends early when everyone is ready
  firstIntroSeconds: 120, // round 1 waits longer, so new players can finish the tutorial
  turnSeconds: 60,       // a bet, bid or backing; then check, pass or fold automatically
  passSeconds: 15, claimSeconds: 15, lateSecondsLeft: 30,

  // Playing alone. You start with some points, and every puzzle takes some away or gives some back.
  solo: {
    start: 30, dailyPuzzles: 5,
    exact: 25, near: [15, 10, 7, 4, 2],    // exact, then 1, 2, 3, 4 and 5 away
    miss: 1,                               // further away than that: lose this much for each 1 away
    maxLoss: 25,                           // the most one puzzle can take, and what no answer costs
    spare: 3, bonus: 5,                    // within 5: for each card left out, and for using the marked card in a Bonus card round
    twists: ['max3', 'exact4', 'all5', 'mix', 'slide', 'maths', 'under', 'two', 'bonus'], // mystery cards on puzzles 3, 5, 7...
    // Infinite mode: how it gets harder is in public/ranks.js, next to the titles.
    infinite: { start: 50, most: 100 },    // points to start with, and the most you can hold
    // Climb: 10 levels. steps: how many steps the easiest exact answer takes. gap: how far off the best 1-step answer is, at least.
    // pay: [exact, [1 away, 2 away...], what each 1 further away costs, the most you can lose]
    perLevel: 3,
    levels: [
      { steps: [1], seconds: 90, pay: [25, [15, 10, 7, 4, 2], 1, 25] },
      { steps: [1, 2], seconds: 90, pay: [25, [12, 8, 5, 2], 2, 25] },
      { steps: [1, 2], seconds: 90, twist: true, pay: [22, [10, 6, 3], 3, 30] },
      { steps: [2], seconds: 80, pay: [20, [8, 4], 4, 30] },
      { steps: [2], seconds: 80, twist: true, pay: [20, [6, 3], 5, 35] },
      { steps: [2, 3], gap: 2, seconds: 70, pay: [18, [5, 2], 6, 35] },
      { steps: [3], gap: 2, seconds: 70, twist: true, pay: [16, [4], 7, 40] },
      { steps: [3], gap: 3, seconds: 60, pay: [14, [2], 8, 40] },
      { steps: [3, 4], gap: 3, seconds: 60, twist: true, pay: [12, [], 9, 45] },
      { steps: [4], gap: 4, seconds: 45, twist: true, pay: [10, [], 10, 50] },
    ],
  },

  // only: the mode a card belongs to (none = both). later: never in the first two rounds.
  // off: not dealt when playing with others, but kept so it can come back (mix and two are still used in solo puzzles).
  // minPlayers: left out of smaller games. tableMax: highest target when playing with others. A rule with {gaps}, and shares of first place such as 1/2, are worked out for the number of players (scaled in engine.js). mods are read by the engine; anything not mentioned works as in a normal round
  mystery: [
    { id: 'max3', name: 'Max 3', blind: 1, rule: 'Use no more than 3 cards.', mods: { maxCards: 3, tableMax: 200 } },
    { id: 'exact4', name: 'Exactly 4', blind: 1, rule: 'Use exactly 4 cards.', mods: { minCards: 4, maxCards: 4 } },
    { id: 'all5', name: 'All in 5', blind: 1, rule: 'Use exactly 5 cards.', mods: { minCards: 5, maxCards: 5 } },
    { id: 'longway', name: 'Long way round', blind: 1, rule: 'More cards beats fewer. Closest still comes first.', mods: { moreCards: true } },
    { id: 'sky', name: 'Sky high', blind: 2, rule: 'The target can be anything up to 2000.', mods: { targetMax: 2000 } },
    { id: 'mix', off: true, name: 'Mix it', blind: 1, rule: 'Use at least one join and at least one + − × ÷.', mods: { needJoin: true, needOp: true } },
    { id: 'slide', name: 'Slide and add', blind: 1, rule: 'Join, + and − only. No × or ÷.', mods: { ops: '+-' } },
    { id: 'maths', name: 'Maths only', blind: 1, rule: 'No joining cards. Just + − × ÷.', mods: { noJoin: true } },
    { id: 'under', name: 'Don’t go over', blind: 2, rule: 'Get closest without going over the target.', mods: { under: true } },
    { id: 'two', off: true, name: 'Two targets', blind: 1, rule: 'There are two targets. Get close to either.', mods: { targets: 2 } },
    { id: 'pass', off: true, name: 'Pass right', blind: 1, rule: 'After the second deal, pass 1 card to the player on your right.', pointsRule: 'Before solving, pass 1 card to the player on your right.', mods: { step: 'pass' } },
    { id: 'shared', off: true, name: 'Shared card', blind: 1, rule: 'The second deal is 1 card each, plus 1 face-up card everyone can use.', pointsRule: 'You get 4 cards, plus 1 face-up card everyone can use.', mods: { shared: true } },
    { id: 'late', name: 'Late card', blind: 2, rule: 'Your last card arrives with 30 seconds left.', mods: { late: true } },
    { id: 'auction', only: 'betting', name: 'Auction', blind: 2, rule: 'No betting. Bid how close you’ll get. The closest bidder must do it to win the pot.', mods: { auction: true } },
    { id: 'second', only: 'betting', name: 'Second bet', blind: 2, rule: 'Bet again after solving, before anyone shows.', mods: { secondBet: true } },
    { id: 'callit', only: 'betting', minPlayers: 3, name: 'Call it', blind: 1, rule: 'After betting, put 1 chip on another player to win.', mods: { callIt: true } },
    { id: 'quick', name: 'Quick', blind: 1, rule: 'Only 30 seconds to solve.', mods: { solveSeconds: 30 } },
    // only when playing alone
    { id: 'bonus', only: 'solo', name: 'Bonus card', blind: 1, rule: 'Use the card with the star for 5 extra points.', mods: { bonus: true } },
    { id: 'double', off: true, only: 'points', name: 'Double points', blind: 1, rule: 'Everything you score this round counts twice.', mods: { times: 2 } },
    { id: 'bullseye', off: true, only: 'points', name: 'Bullseye', blind: 1, rule: 'Hit the target exactly and score 3 extra points, win or lose.', mods: { exactBonus: 3 } },
    { id: 'allin', off: true, only: 'points', name: 'All or nothing', blind: 1, rule: 'Only the closest player scores. They get 8 points.', mods: { onlyFirst: 8 } },
    { id: 'back', only: 'points', name: 'Back yourself', blind: 1, rule: 'After solving, say if you think you’re {top}. Right: {win} extra. Wrong: lose {lose}.', mods: { claim: { top: 1 / 3, win: 1 / 2, lose: 1 / 3 } } },
    { id: 'pickpocket', only: 'points', later: true, name: 'Pickpocket', blind: 1, rule: 'The closest player steals {steal} from the rival with the most points.', mods: { steal: 0.4 } },
    { id: 'underdog', only: 'points', later: true, name: 'Underdog', blind: 1, rule: '{low} scores double this round.', mods: { underdog: 2, low: 1 / 2 } },
  ],
};
