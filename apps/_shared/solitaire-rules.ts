export type Game = 'klondike' | 'freecell';
type Card = number;
export type Deal = { stock: Card[]; waste: Card[]; columns: Card[][]; covered: number[]; cells: (Card | null)[]; foundations: Card[][] };
export type Place = { area: 'column' | 'cell' | 'foundation' | 'waste'; index: number; start?: number };
export const suits = ['♠︎', '♥︎', '♣︎', '♦︎'];
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const suit = (card: Card) => Math.floor(card / 13);
export const rank = (card: Card) => card % 13 + 1;
export const aceToKing = (card: Card) => ranks[rank(card) - 1];
export const red = (card: Card) => suit(card) % 2 === 1;

export function newDeal(game: Game, ordered?: number[]): Deal {
  const stock = ordered ? [...ordered] : Array.from({ length: 52 }, (_, index) => index);
  for (let i = ordered ? 0 : stock.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [stock[i], stock[j]] = [stock[j], stock[i]];
  }
  const columns = Array.from({ length: game === 'klondike' ? 7 : 8 }, (_, index) =>
    stock.splice(0, game === 'klondike' ? index + 1 : index < 4 ? 7 : 6));
  return { stock, waste: [], columns, covered: columns.map((_, i) => game === 'klondike' ? i : 0),
    cells: Array.from({ length: game === 'freecell' ? 4 : 0 }, () => null), foundations: [[], [], [], []] };
}

function descends(upper: Card, lower: Card) {
  return rank(upper) === rank(lower) + 1 && red(upper) !== red(lower);
}

export function stack(deal: Deal, place: Place): Card[] {
  if (place.area === 'column') {
    const from = place.start ?? Math.max(0, deal.columns[place.index].length - 1);
    if (from < deal.covered[place.index]) return [];
    const cards = deal.columns[place.index].slice(from);
    return cards.every((card, index) => !index || descends(cards[index - 1], card)) ? cards : [];
  }
  const card = place.area === 'cell' ? deal.cells[place.index] : place.area === 'waste'
    ? deal.waste.at(-1) : deal.foundations[place.index].at(-1);
  return card == null ? [] : [card];
}

export function move(game: Game, deal: Deal, from: Place, to: Place): Deal | undefined {
  if ((from.area === to.area && from.index === to.index) || to.area === 'waste') return;
  const cards = stack(deal, from);
  const first = cards[0];
  if (first === undefined || (game === 'freecell' && from.area === 'foundation')) return;
  if (to.area === 'column') {
    const parent = deal.columns[to.index].at(-1);
    if (parent !== undefined ? !descends(parent, first) : game === 'klondike' && rank(first) !== 13) return;
    if (game === 'freecell') {
      const empty = deal.columns.filter((column, index) => index !== to.index && !column.length).length;
      const free = deal.cells.filter(card => card === null).length;
      if (cards.length > (free + 1) * 2 ** empty) return;
    }
  } else if (to.area === 'cell') {
    if (cards.length !== 1 || deal.cells[to.index] !== null) return;
  } else if (cards.length !== 1 || suit(first) !== to.index || rank(first) !== deal.foundations[to.index].length + 1) return;
  const next = structuredClone(deal);
  if (from.area === 'column') {
    const column = next.columns[from.index];
    column.splice(column.length - cards.length);
    next.covered[from.index] = Math.max(0, Math.min(next.covered[from.index], column.length - 1));
  } else if (from.area === 'cell') next.cells[from.index] = null;
  else if (from.area === 'waste') next.waste.pop();
  else next.foundations[from.index].pop();
  if (to.area === 'column') next.columns[to.index].push(...cards);
  else if (to.area === 'cell') next.cells[to.index] = first;
  else next.foundations[to.index].push(first);
  return next;
}

export function draw(deal: Deal): Deal | undefined {
  if (!deal.stock.length && !deal.waste.length) return;
  return deal.stock.length
    ? { ...deal, stock: deal.stock.slice(0, -1), waste: [...deal.waste, deal.stock.at(-1)!] }
    : { ...deal, stock: [...deal.waste].reverse(), waste: [] };
}
