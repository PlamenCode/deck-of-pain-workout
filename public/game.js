export const suits = [
  { symbol: '♠', name: 'Spades', exercise: 'Push-ups' },
  { symbol: '♥', name: 'Hearts', exercise: 'Squats' },
  { symbol: '♣', name: 'Clubs', exercise: 'Sit-ups' },
  { symbol: '♦', name: 'Diamonds', exercise: 'Burpees' },
];
export const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
export const value = card => card.rank === 'A' ? 11 : ['J','Q','K'].includes(card.rank) ? 10 : Number(card.rank);
export function newWorkout(random = Math.random) {
  const deck = suits.flatMap((_, suit) => ranks.map(rank => ({ suit, rank })));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return { id: crypto.randomUUID(), started: new Date().toISOString(), deck, drawn: 0, completed: 0, totals: [0,0,0,0], revision: 0 };
}
export function advance(state, action) {
  if (action === 'draw' && state.drawn === state.completed && state.drawn < 52) state.drawn++;
  else if (action === 'complete' && state.drawn === state.completed + 1) {
    const card = state.deck[state.completed++];
    state.totals[card.suit] += value(card);
    if (state.completed === 52) state.finished = new Date().toISOString();
  } else throw new Error('This card has already changed. Refresh and try again.');
  state.revision++;
  return state;
}
