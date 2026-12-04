import { distanceMeters } from '../shared/domain.js';
import { training } from './training.js';

const stop = new Set('va la bi co o tai nhung mot da rat de trong cho cac nhieu lai voi ngay'.split(' '));

export function words(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').match(/[a-z0-9]+/g) ?? [];
}

function features(text) {
  const tokens = words(text);
  const unigrams = tokens.filter((token) => token.length > 1 && !stop.has(token));
  const bigrams = tokens.slice(1).map((token, index) => `${tokens[index]} ${token}`);
  return new Set([...unigrams, ...bigrams]);
}

const vocabulary = new Set();
const model = Object.entries(training).map(([category, samples]) => {
  const counts = new Map();
  let total = 0;
  for (const sample of samples) {
    for (const term of features(sample)) {
      vocabulary.add(term);
      counts.set(term, (counts.get(term) ?? 0) + 1);
      total++;
    }
  }
  return { category, counts, total };
});

export function classify(text) {
  const known = [...features(text)].filter((term) => vocabulary.has(term));
  if (known.length < 2) return { category: 'other', confidence: 'low' };

  const ranks = model.map(({ category, counts, total }) => ({
    category,
    score: known.reduce((sum, term) => sum + Math.log(((counts.get(term) ?? 0) + 1) / (total + vocabulary.size)), 0),
  })).sort((a, b) => b.score - a.score);
  const margin = ranks[0].score - ranks[1].score;
  return margin >= 1
    ? { category: ranks[0].category, confidence: margin >= 2.6 ? 'high' : 'medium' }
    : { category: 'other', confidence: 'low' };
}

function overlap(first, second) {
  const intersection = [...first].filter((token) => second.has(token)).length;
  return intersection / (first.size + second.size - intersection || 1);
}

export function findDuplicates(draft, candidates) {
  const title = new Set(words(draft.title).filter((word) => !stop.has(word)));
  const text = new Set(words(`${draft.title} ${draft.description}`).filter((word) => !stop.has(word)));
  return candidates.flatMap((report) => {
    const distance = distanceMeters(draft, report);
    if (distance > 150 || report.category !== draft.category) return [];

    const description = new Set(words(`${report.title} ${report.description}`).filter((word) => !stop.has(word)));
    const similarity = Math.max(overlap(title, new Set(words(report.title).filter((word) => !stop.has(word)))) * 0.92, overlap(text, description));
    if (similarity < 0.26 && (draft.category === 'other' || distance > 35)) return [];

    return [{ id: report.id, title: report.title, distance: Math.round(distance), score: similarity * 0.7 + (1 - distance / 150) * 0.3 }];
  }).sort((a, b) => b.score - a.score).slice(0, 3).map(({ id, title: name, distance }) => ({ id, title: name, distance }));
}
