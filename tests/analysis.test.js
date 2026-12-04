import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, findDuplicates } from '../server/analysis.js';
import { distanceMeters, insideCity } from '../shared/domain.js';

test('Vietnamese classification uses context with and without diacritics', () => {
  const cases = [
    ['Đường có ổ gà, mặt nhựa nứt to', 'road'],
    ['Ngập sâu sau trận mưa, nước dâng làm xe chết máy', 'flood'],
    ['Tui rac vut gan cho, boc mui ngoai via he', 'waste'],
    ['Đèn đường tắt cả đêm, đoạn đường mất chiếu sáng', 'light'],
  ];
  for (const [text, category] of cases) assert.equal(classify(text).category, category);
  assert.deepEqual(classify('Bên kia hình như có vấn đề'), { category: 'other', confidence: 'low' });
});

test('duplicates use both distance and category with weak matches excluded', () => {
  const draft = { title: 'Ổ gà lớn sát giao lộ', description: 'Mặt đường nứt thành hố sâu ở làn xe máy.', category: 'road', lat: 10.78, lng: 106.70 };
  const candidates = [
    { ...draft, id: 'close', lat: 10.7802 },
    { ...draft, id: 'far', lat: 10.792 },
    { ...draft, id: 'wrong-kind', category: 'flood' },
    { ...draft, id: 'different', lat: 10.781, title: 'Gạch lát vỉa hè vỡ', description: 'Ảnh hiện trường cạnh cửa hàng.' },
  ];
  assert.deepEqual(findDuplicates(draft, candidates).map(({ id }) => id), ['close']);
  assert.equal(Math.round(distanceMeters(draft, candidates[0])), 22);
  assert.equal(insideCity(draft), true);
  assert.equal(insideCity({ lat: 21, lng: 105 }), false);
});
