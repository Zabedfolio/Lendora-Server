import test from 'node:test';
import assert from 'node:assert/strict';
import { rangesOverlap } from '../src/services/availabilityService.js';
import { calculateBookingPrice, calculateInclusiveDays } from '../src/utils/pricing.js';

test('rangesOverlap: non-overlapping ranges return false', () => {
  assert.equal(rangesOverlap('2026-12-01', '2026-12-03', '2026-12-04', '2026-12-06'), false);
  assert.equal(rangesOverlap('2026-12-10', '2026-12-12', '2026-12-05', '2026-12-09'), false);
});

test('rangesOverlap: partial overlap returns true', () => {
  assert.equal(rangesOverlap('2026-12-01', '2026-12-05', '2026-12-04', '2026-12-08'), true);
});

test('rangesOverlap: full containment returns true', () => {
  assert.equal(rangesOverlap('2026-12-01', '2026-12-10', '2026-12-03', '2026-12-05'), true);
  assert.equal(rangesOverlap('2026-12-03', '2026-12-05', '2026-12-01', '2026-12-10'), true);
});

test('rangesOverlap: touching inclusive edge dates return true', () => {
  assert.equal(rangesOverlap('2026-12-01', '2026-12-05', '2026-12-05', '2026-12-07'), true);
});

test('calculateInclusiveDays & calculateBookingPrice compute inclusive totals accurately', () => {
  assert.equal(calculateInclusiveDays('2026-12-10', '2026-12-10'), 1);
  assert.equal(calculateInclusiveDays('2026-12-10', '2026-12-12'), 3);

  const pricing = calculateBookingPrice(50, '2026-12-10', '2026-12-12', 5);
  assert.equal(pricing.totalDays, 3);
  assert.equal(pricing.subtotal, '150.00');
  assert.equal(pricing.serviceFee, '7.50');
  assert.equal(pricing.totalPrice, '157.50');
});
