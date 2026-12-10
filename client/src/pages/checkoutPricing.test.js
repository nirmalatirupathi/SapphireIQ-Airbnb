import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCheckoutPrice } from './checkoutPricing.js';

test('calculates native-currency nights and fees at minor-unit precision', () => {
  assert.deepEqual(calculateCheckoutPrice({
    pricePerNight: 19.99,
    cleaningFee: 4.5,
    serviceFee: 1.25,
    currency: 'eur',
  }, '2027-01-10', '2027-01-13'), {
    nights: 3,
    pricePerNight: 19.99,
    subtotal: 59.97,
    cleaningFee: 4.5,
    serviceFee: 1.25,
    total: 65.72,
    totalMinor: 6572,
    currency: 'eur',
  });
});

test('treats a missing legacy listing currency as USD', () => {
  assert.equal(calculateCheckoutPrice({
    pricePerNight: 100,
    cleaningFee: 20,
    serviceFee: 10,
  }, '2027-01-10', '2027-01-12').currency, 'USD');
});

test('rejects invalid dates, invalid precision, and non-positive totals', () => {
  const listing = { pricePerNight: 10, cleaningFee: 0, serviceFee: 0 };
  assert.equal(calculateCheckoutPrice(listing, '2027-01-12', '2027-01-10'), null);
  assert.equal(calculateCheckoutPrice(listing, 'bad', '2027-01-12'), null);
  assert.equal(calculateCheckoutPrice({ ...listing, pricePerNight: 10.001 }, '2027-01-10', '2027-01-11'), null);
  assert.equal(calculateCheckoutPrice({ ...listing, pricePerNight: 0 }, '2027-01-10', '2027-01-11'), null);
});

test('calculates INR pricing end to end at minor-unit precision', () => {
  assert.deepEqual(calculateCheckoutPrice({
    pricePerNight: 5999,
    cleaningFee: 499,
    serviceFee: 299,
    currency: 'inr',
  }, '2027-02-10', '2027-02-13'), {
    nights: 3,
    pricePerNight: 5999,
    subtotal: 17997,
    cleaningFee: 499,
    serviceFee: 299,
    total: 18795,
    totalMinor: 1879500,
    currency: 'inr',
  });
});

test('calculates USD pricing end to end at minor-unit precision', () => {
  assert.deepEqual(calculateCheckoutPrice({
    pricePerNight: 120,
    cleaningFee: 25,
    serviceFee: 15,
    currency: 'usd',
  }, '2027-01-10', '2027-01-13'), {
    nights: 3,
    pricePerNight: 120,
    subtotal: 360,
    cleaningFee: 25,
    serviceFee: 15,
    total: 400,
    totalMinor: 40000,
    currency: 'usd',
  });
});

test('rejects an unsupported pricing currency before reaching checkout', () => {
  assert.equal(calculateCheckoutPrice({
    pricePerNight: 100,
    cleaningFee: 0,
    serviceFee: 0,
    currency: 'jpy',
  }, '2027-01-10', '2027-01-11'), null);
});
