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
  { formula: '⟨↓[science]⟩_0.5∧¬⟨↓[science]↓[translated]⟩_0.2', says: 'With probability at least 0.5 {x} has a science child, and the probability that {x} has a science child with a translated child is less than 0.2.' },
  { formula: '⟨↓[science]↓[book]∪↓↓[scifi]↓[book]⟩_0.8', says: 'With probability at least 0.8, a science child of {x} has a book as a child or a scifi node two levels below {x} has one.' },
  { formula: '⟨↓↓[scifi]↓[book∧¬award]⟩_0.2', says: 'With probability at least 0.2, a scifi node two levels below {x} has a child that is a book without an award.' },
  { formula: '¬⟨↓↓↓[¬book]⟩_0.01', says: 'The probability that a node three levels below {x} is not a book is less than 0.01.' },
  { formula: '⟨↓[category]↓[category∧⟨↓[translated]⟩_1]⟩_1', says: 'With probability 1, {x} has a category child with a category child that has, with probability 1, a translated child.' },
  { formula: '⟨↓↓[fantasy]↓≠_price↓↓[fantasy]↓⟩_0.85', says: 'With probability at least 0.85, two children of a fantasy node two levels below {x} have different prices.' },
  { formula: '⟨↓↓[fantasy]↓≠_author↓↓[fantasy]↓⟩_0.7∧¬⟨↓↓[fantasy]↓≠_author↓↓[fantasy]↓⟩_0.71', says: 'The probability that two children of a fantasy node two levels below {x} have different authors is at least 0.7 and less than 0.71.' },
  { formula: '¬⟨↓[science]↓[translated]=_author↓[science]↓[¬translated]⟩_0.01', says: 'The probability that a translated child and a child that is not translated of a science child of {x} have the same author is less than 0.01.' },
  { formula: '⟨↓[fiction]↓↓≠_author↓[fiction]↓↓⟩_0.9', says: 'With probability at least 0.9, two nodes two levels below a fiction child of {x} have different authors.' },
  { formula: '⟨↓↓[book]≠_author↓↓[book]⟩_0.3', says: 'With probability at least 0.3, two books two levels below {x} have different authors.' },
];

export function nextSuggested(seen: readonly number[], count: number, random: () => number = Math.random): { pick: number; seen: number[] } {
  const all = Array.from({ length: count }, (_, i) => i);
  const round = seen.length >= count ? [] : seen;
  const last = seen.length ? seen[seen.length - 1] : -1;
  const left = all.filter(i => !round.includes(i) && (count === 1 || i !== last));
  const pick = left[Math.min(left.length - 1, Math.floor(random() * left.length))];
  return { pick, seen: [...round, pick] };
}
