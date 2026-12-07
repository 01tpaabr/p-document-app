export interface Suggested {
  formula: string;
  says: string;
}

export const SUGGESTED: Suggested[] = [
  { formula: '⟨↓↓[scifi]↓[award]⟩_0.4', says: 'With probability at least 0.4, a scifi node two levels below {x} has a child with an award.' },
  { formula: '⟨↓↓[translated]∪↓↓↓[translated]⟩_1', says: 'With probability 1, there is a translated node two or three levels below {x}.' },
  { formula: '⟨↓[¬⟨↓[category]⟩_0.01]↓[book]⟩_0.5', says: 'With probability at least 0.5, a child of {x} has a book as a child and, with probability less than 0.01, a category as a child.' },
  { formula: '⟨↓[⟨↓↓[award]⟩_0.8]⟩_1', says: 'With probability 1, a child of {x} has, with probability at least 0.8, a node with an award two levels below it.' },
  { formula: '⟨↓[fiction]↓[¬scifi]↓[award]⟩_0.8', says: 'With probability at least 0.8, {x} has a fiction child with a child that is not scifi and has a child with an award.' },
  { formula: '⟨↓[classics]↓[drama]↓[play]⟩_1∧¬⟨↓[science]↓[book]⟩_0.6', says: 'With probability 1, {x} has a classics child whose drama child has a play as a child, and the probability that {x} has a science child with a book as a child is less than 0.6.' },
  { formula: '⟨↓↓[fantasy]↓=_price↓↓[scifi]↓⟩_0.3', says: 'With probability at least 0.3, a child of a fantasy node and a child of a scifi node, both two levels below {x}, have the same price.' },
  { formula: '¬⟨↓↓[drama]↓≠_author↓↓[drama]↓⟩_0.01', says: 'The probability that two children of a drama node two levels below {x} have different authors is less than 0.01.' },
  { formula: '¬⟨↓↓[scifi]↓≠_price↓↓[scifi]↓⟩_0.01', says: 'The probability that two children of a scifi node two levels below {x} have different prices is less than 0.01.' },
  { formula: '⟨↓[classics]↓[⟨↓≠_price↓⟩_0.4]⟩_1', says: 'With probability 1, {x} has a classics child with a child that, with probability at least 0.4, has two children with different prices.' },
  { formula: '⟨↓↓↓[award]≠_author↓↓↓[award]⟩_0.3', says: 'With probability at least 0.3, two nodes with an award three levels below {x} have different authors.' },
  { formula: '¬⟨↓[fiction]↓↓=_price↓[classics]↓↓⟩_0.01', says: 'The probability that a node two levels below a fiction child of {x} and a node two levels below a classics child of {x} have the same price is less than 0.01.' },
];

export function nextSuggested(seen: readonly number[], count: number, random: () => number = Math.random): { pick: number; seen: number[] } {
  const all = Array.from({ length: count }, (_, i) => i);
  const round = seen.length >= count ? [] : seen;
  const last = seen.length ? seen[seen.length - 1] : -1;
  const left = all.filter(i => !round.includes(i) && (count === 1 || i !== last));
  const pick = left[Math.min(left.length - 1, Math.floor(random() * left.length))];
  return { pick, seen: [...round, pick] };
}
