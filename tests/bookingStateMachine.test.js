import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidTransition } from '../src/services/bookingService.js';

test('Booking state machine allows valid transitions', () => {
  assert.equal(isValidTransition('pending', 'confirmed'), true);
  assert.equal(isValidTransition('pending', 'rejected'), true);
  assert.equal(isValidTransition('pending', 'cancelled'), true);
  assert.equal(isValidTransition('confirmed', 'cancelled'), true);
  assert.equal(isValidTransition('confirmed', 'ongoing'), true);
  assert.equal(isValidTransition('ongoing', 'completed'), true);
});

test('Booking state machine blocks invalid transitions', () => {
  assert.equal(isValidTransition('pending', 'completed'), false);
  assert.equal(isValidTransition('rejected', 'confirmed'), false);
  assert.equal(isValidTransition('cancelled', 'confirmed'), false);
  assert.equal(isValidTransition('completed', 'cancelled'), false);
  assert.equal(isValidTransition('ongoing', 'cancelled'), false);
});
