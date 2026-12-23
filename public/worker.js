importScripts('/core.js');
onmessage = e => { const { id, cards, targets, suit, mods } = e.data, b = Core.best(cards, targets, suit, mods, 4); postMessage({ id, best: b && { text: Core.text(b.tree, cards), value: b.value, distance: b.key[0], cards: b.used.length } }); };
