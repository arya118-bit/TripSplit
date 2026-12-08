import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryExpenditureData,
  buildDailyExpenditureData,
} from '../expenseCharts.js';

test('buildCategoryExpenditureData aggregates amounts, percentages, and sorts descending', () => {
  const expenses = [
    { category: 'food', amount_paise: 30000 },
    { category: 'food', amount_paise: 20000 },
    { category: 'stay', amount_paise: 100000 },
    { category: 'transport', amount_paise: 50000 },
  ];

  const data = buildCategoryExpenditureData(expenses, 'INR');

  assert.equal(data.length, 3);
  assert.equal(data[0].category, 'stay');
  assert.equal(data[0].amountPaise, 100000);
  assert.equal(data[0].amount, 1000);
  assert.equal(data[0].percentage, 50);

  assert.equal(data[1].category, 'food');
  assert.equal(data[1].amountPaise, 50000);
  assert.equal(data[1].count, 2);
  assert.equal(data[1].percentage, 25);

  assert.equal(data[2].category, 'transport');
  assert.equal(data[2].percentage, 25);
});

test('buildDailyExpenditureData groups by day chronologically and separates fixed vs regular', () => {
  const expenses = [
    { incurred_at: '2026-12-10T10:00:00', amount_paise: 25000, is_fixed_cost: false },
    { incurred_at: '2026-12-10T18:30:00', amount_paise: 75000, is_fixed_cost: true },
    { incurred_at: '2026-12-08T09:15:00', amount_paise: 15000, is_fixed_cost: false },
  ];

  const data = buildDailyExpenditureData(expenses, 'INR');

  assert.equal(data.length, 2);
  assert.equal(data[0].dayKey, '2026-12-08');
  assert.equal(data[0].totalPaise, 15000);
  assert.equal(data[0].regularPaise, 15000);
  assert.equal(data[0].fixedPaise, 0);

  assert.equal(data[1].dayKey, '2026-12-10');
  assert.equal(data[1].totalPaise, 100000);
  assert.equal(data[1].regularPaise, 25000);
  assert.equal(data[1].fixedPaise, 75000);
  assert.equal(data[1].count, 2);
});

test('chart helpers return empty arrays when no expenses exist', () => {
  assert.deepEqual(buildCategoryExpenditureData([], 'INR'), []);
  assert.deepEqual(buildDailyExpenditureData([], 'INR'), []);
});
