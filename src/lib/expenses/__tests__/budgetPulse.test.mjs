import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGET_ALERT_THRESHOLDS,
  evaluateBudgetPulse,
  detectCrossedBudgetThreshold,
} from '../budgetPulse.js';

describe('evaluateBudgetPulse', () => {
  it('exposes the exact 50, 75, 90, 100 alert thresholds', () => {
    assert.deepEqual(BUDGET_ALERT_THRESHOLDS, [50, 75, 90, 100]);
  });

  it('handles unset / null / zero budget gracefully while still tracking spending & top category', () => {
    const expenses = [
      { amount_paise: 120_000, category: 'food', is_fixed_cost: false },
      { amount_paise: 350_000, category: 'stay', is_fixed_cost: true },
    ];
    const pulse = evaluateBudgetPulse({ budgetPaise: null, expenses, currency: 'INR' });

    assert.equal(pulse.hasBudget, false);
    assert.equal(pulse.status, 'unset');
    assert.equal(pulse.totalSpentPaise, 470_000);
    assert.equal(pulse.fixedSpentPaise, 350_000);
    assert.equal(pulse.regularSpentPaise, 120_000);
    assert.equal(pulse.remainingPaise, null);
    assert.equal(pulse.percentage, null);
    assert.deepEqual(pulse.reachedThresholds, []);
    assert.deepEqual(pulse.alerts, []);
    assert.equal(pulse.activeAlert, null);
    assert.equal(pulse.highestSpendingCategory.category, 'stay');
    assert.equal(pulse.highestSpendingCategory.totalPaise, 350_000);

    const zeroPulse = evaluateBudgetPulse({ budgetPaise: 0, expenses: [] });
    assert.equal(zeroPulse.hasBudget, false);
    assert.equal(zeroPulse.highestSpendingCategory, null);
  });

  it('reports healthy within-budget state below 50%', () => {
    const pulse = evaluateBudgetPulse({
      budgetPaise: 1_000_000, // ₹10,000
      expenses: [{ amount_paise: 499_999, category: 'food' }],
      currency: 'INR',
    });

    assert.equal(pulse.hasBudget, true);
    assert.equal(pulse.isWithinBudget, true);
    assert.equal(pulse.isOverBudget, false);
    assert.equal(pulse.isAtLimit, false);
    assert.equal(pulse.status, 'healthy');
    assert.equal(pulse.remainingPaise, 500_001);
    assert.deepEqual(pulse.reachedThresholds, []);
    assert.equal(pulse.highestReachedThreshold, null);
    assert.equal(pulse.alerts.length, 0);
  });

  it('triggers exact integer threshold boundaries at 50%, 75%, 90%, and 100%', () => {
    // Use a denominator where floating-point division could drift (e.g. ₹333.33 / non-powers of 2)
    const budget = 300_000;

    const at50 = evaluateBudgetPulse({
      budgetPaise: budget,
      expenses: [{ amount_paise: 150_000, category: 'food' }],
    });
    assert.deepEqual(at50.reachedThresholds, [50]);
    assert.equal(at50.status, 'info');
    assert.equal(at50.activeAlert.id, '50');
    assert.equal(at50.isWithinBudget, true);

    const at75 = evaluateBudgetPulse({
      budgetPaise: budget,
      expenses: [{ amount_paise: 225_000, category: 'stay' }],
    });
    assert.deepEqual(at75.reachedThresholds, [50, 75]);
    assert.equal(at75.status, 'caution');
    assert.equal(at75.activeAlert.id, '75');
    assert.equal(at75.alerts.length, 2);

    const at90 = evaluateBudgetPulse({
      budgetPaise: budget,
      expenses: [{ amount_paise: 270_000, category: 'transport' }],
    });
    assert.deepEqual(at90.reachedThresholds, [50, 75, 90]);
    assert.equal(at90.status, 'warning');
    assert.equal(at90.activeAlert.id, '90');
    assert.equal(at90.alerts.length, 3);

    const at100 = evaluateBudgetPulse({
      budgetPaise: budget,
      expenses: [{ amount_paise: 300_000, category: 'activity' }],
    });
    assert.deepEqual(at100.reachedThresholds, [50, 75, 90, 100]);
    assert.equal(at100.isAtLimit, true);
    assert.equal(at100.isOverBudget, false);
    assert.equal(at100.isWithinBudget, true);
    assert.equal(at100.remainingPaise, 0);
    assert.equal(at100.status, 'limit');
    assert.equal(at100.activeAlert.id, '100');
    assert.equal(at100.alerts.length, 4);
  });

  it('prevents false threshold firing 1 paisa before an exact boundary', () => {
    // 75% of 100_000 is 75_000; 74_999 must NOT reach 75%
    const justBelow75 = evaluateBudgetPulse({
      budgetPaise: 100_000,
      expenses: [{ amount_paise: 74_999, category: 'food' }],
    });
    assert.deepEqual(justBelow75.reachedThresholds, [50]);
    assert.equal(justBelow75.highestReachedThreshold, 50);
  });

  it('reports exceeded state with exact overspent amount and caps progressPercent at 100', () => {
    const over = evaluateBudgetPulse({
      budgetPaise: 500_000,
      expenses: [
        { amount_paise: 400_000, category: 'stay' },
        { amount_paise: 185_000, category: 'food' },
      ],
      currency: 'INR',
    });

    assert.equal(over.isOverBudget, true);
    assert.equal(over.isWithinBudget, false);
    assert.equal(over.status, 'exceeded');
    assert.equal(over.statusLabel, 'Exceeding budget');
    assert.equal(over.remainingPaise, -85_000);
    assert.equal(over.overspentPaise, 85_000);
    assert.equal(over.percentage, 117);
    assert.equal(over.progressPercent, 100);
    assert.equal(over.activeAlert.id, 'exceeded');
    assert.equal(over.activeAlert.exceeded, true);
    assert.deepEqual(over.reachedThresholds, [50, 75, 90, 100]);
  });

  it('breaks category ties deterministically by alphabetical label and ignores negative/invalid amounts', () => {
    const pulse = evaluateBudgetPulse({
      budgetPaise: 1_000_000,
      expenses: [
        { amount_paise: 100_000, category: 'transport' }, // Transport
        { amount_paise: 100_000, category: 'activity' }, // Activities & Tickets
        { amount_paise: -50_000, category: 'food' },
        { amount_paise: Number.NaN, category: 'other' },
      ],
    });
    assert.equal(pulse.totalSpentPaise, 200_000);
    assert.equal(pulse.highestSpendingCategory.category, 'activity');
  });
});

describe('detectCrossedBudgetThreshold', () => {
  it('returns null when budget is unset or spending decreases/stays flat', () => {
    assert.equal(
      detectCrossedBudgetThreshold({ previousSpentPaise: 0, nextSpentPaise: 50_000, budgetPaise: null }),
      null
    );
    assert.equal(
      detectCrossedBudgetThreshold({ previousSpentPaise: 80_000, nextSpentPaise: 60_000, budgetPaise: 100_000 }),
      null
    );
    assert.equal(
      detectCrossedBudgetThreshold({ previousSpentPaise: 50_000, nextSpentPaise: 50_000, budgetPaise: 100_000 }),
      null
    );
  });

  it('returns the highest newly crossed threshold when jumping multiple tiers', () => {
    const crossed = detectCrossedBudgetThreshold({
      previousSpentPaise: 40_000,
      nextSpentPaise: 92_000,
      budgetPaise: 100_000,
      currency: 'INR',
    });
    assert.equal(crossed.threshold, 90);
    assert.equal(crossed.exceeded, false);
    assert.equal(crossed.level, 'warning');
  });

  it('returns exact 100% critical alert and over-budget exceeded alert distinctly', () => {
    const exact100 = detectCrossedBudgetThreshold({
      previousSpentPaise: 95_000,
      nextSpentPaise: 100_000,
      budgetPaise: 100_000,
    });
    assert.equal(exact100.threshold, 100);
    assert.equal(exact100.exceeded, false);
    assert.equal(exact100.level, 'critical');

    const over = detectCrossedBudgetThreshold({
      previousSpentPaise: 100_000,
      nextSpentPaise: 105_000,
      budgetPaise: 100_000,
    });
    assert.equal(over.threshold, 100);
    assert.equal(over.exceeded, true);
    assert.equal(over.level, 'exceeded');
    assert.match(over.message, /105%/);
  });

  it('returns null when staying within the same tier above 75%', () => {
    const stay = detectCrossedBudgetThreshold({
      previousSpentPaise: 76_000,
      nextSpentPaise: 89_000,
      budgetPaise: 100_000,
    });
    assert.equal(stay, null);
  });
});
