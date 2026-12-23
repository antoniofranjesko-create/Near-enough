// NEAR ENOUGH: every number a playtest might change lives here.
'use strict';
module.exports = {
  minPlayers: 3, maxPlayers: 6,
  rounds: 6, startingChips: 10,
  values: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [10, 1]], // [value, copies per suit]
  suits: ['S', 'H', 'D', 'C'],
  firstDeal: 3, secondDeal: 2,
  minCards: 1, maxCards: 5,
  targetMin: 1, targetMax: 555,
  solveSeconds: 90,
  maxBet: 3,             // chips per player per betting round, blind not included
  introSeconds: 30,      // time to read the mystery card; ends early when everyone is ready
  turnSeconds: 60,       // a bet, bid or backing; then check, pass or fold automatically
  passSeconds: 15, marketSeconds: 30, lateSecondsLeft: 30,

  // mods are read by the engine; anything not mentioned works as in a normal round
  mystery: [
    { id: 'max3', name: 'Max 3', blind: 1, rule: 'Use no more than 3 cards.', mods: { maxCards: 3 } },
    { id: 'exact4', name: 'Exactly 4', blind: 1, rule: 'Use exactly 4 cards.', mods: { minCards: 4, maxCards: 4 } },
    { id: 'all5', name: 'All in 5', blind: 1, rule: 'Use all 5 of your cards.', mods: { minCards: 5, maxCards: 5 } },
    { id: 'longway', name: 'Long way round', blind: 1, rule: 'More cards beats fewer. Closest still comes first.', mods: { moreCards: true } },
    { id: 'sky', name: 'Sky high', blind: 2, rule: 'The target can be anything up to 2000.', mods: { targetMax: 2000 } },
    { id: 'mix', name: 'Mix it', blind: 1, rule: 'Use at least one join and at least one + − × ÷.', mods: { needJoin: true, needOp: true } },
    { id: 'slide', name: 'Slide and add', blind: 1, rule: 'Join, + and − only. No × or ÷.', mods: { ops: '+-' } },
    { id: 'maths', name: 'Maths only', blind: 1, rule: 'No joining cards. The target is 300 or less.', mods: { noJoin: true, targetMax: 300 } },
    { id: 'under', name: 'Don’t go over', blind: 2, rule: 'Get closest without going over the target.', mods: { under: true } },
    { id: 'two', name: 'Two targets', blind: 1, rule: 'There are two targets. Get close to either.', mods: { targets: 2 } },
    { id: 'pass', name: 'Pass right', blind: 1, rule: 'After the second deal, pass 1 card to the player on your right.', mods: { step: 'pass' } },
    { id: 'market', name: 'Market', blind: 1, rule: 'After the second deal, trade cards for 30 seconds.', mods: { step: 'market' } },
    { id: 'shared', name: 'Shared card', blind: 1, rule: 'The second deal is 1 card each, plus 1 face-up card everyone can use.', mods: { shared: true } },
    { id: 'late', name: 'Late card', blind: 2, rule: 'Your last card arrives with 30 seconds left.', mods: { late: true } },
    { id: 'finish', name: 'Suit finish', blind: 1, rule: 'Win with a last card in the target’s suit for 1 extra chip.', mods: { suitFinish: 1 } },
    { id: 'flush', name: 'Flush', blind: 1, rule: 'Win with a flush or suited run for 2 extra chips.', mods: { flushBonus: 2 } },
    { id: 'auction', name: 'Auction', blind: 2, rule: 'No betting. Bid how close you’ll get. The lowest bidder must do it to win the pot.', mods: { auction: true } },
    { id: 'second', name: 'Second bet', blind: 2, rule: 'Bet again after solving, before anyone shows.', mods: { secondBet: true } },
    { id: 'callit', name: 'Call it', blind: 1, rule: 'After betting, put 1 chip on another player to win.', mods: { callIt: true } },
    { id: 'quick', name: 'Quick', blind: 1, rule: 'Only 30 seconds to solve.', mods: { solveSeconds: 30 } },
  ],
};
