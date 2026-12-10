import test from 'node:test';
import assert from 'node:assert/strict';
import { getPaymentConfirmationState } from './confirmationState.js';

test('confirms only a backend-confirmed and paid booking', () => {
  assert.equal(
    getPaymentConfirmationState({ status: 'confirmed', paymentStatus: 'paid' }),
    'paid'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'completed', paymentStatus: 'paid' }),
    'paid'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'confirmed', paymentStatus: 'unpaid' }),
    'pending'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'pending', paymentStatus: 'paid' }),
    'pending'
  );
});

test('reports pending, failed, expired, and cancelled outcomes distinctly', () => {
  assert.equal(
    getPaymentConfirmationState({ status: 'pending', paymentStatus: 'unpaid' }),
    'pending'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelling', paymentStatus: 'paid' }),
    'cancelling'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelled', paymentStatus: 'failed' }),
    'failed'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelled', paymentStatus: 'expired' }),
    'expired'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelled', paymentStatus: 'cancelled' }),
    'cancelled'
  );
});

test('distinguishes refund processing and completed refunds', () => {
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelled', paymentStatus: 'refund_pending' }),
    'refund_pending'
  );
  assert.equal(
    getPaymentConfirmationState({ status: 'cancelled', paymentStatus: 'refunded' }),
    'refunded'
  );
});

test('does not present a missing booking as confirmed', () => {
  assert.equal(getPaymentConfirmationState(null), 'unavailable');
});
