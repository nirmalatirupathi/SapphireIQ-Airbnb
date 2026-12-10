import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCY_STORAGE_KEY,
  DEFAULT_CURRENCY,
  EXCHANGE_RATE_STORAGE_KEY,
  SUPPORTED_CURRENCIES,
  convertCurrency,
  formatCurrency,
  normalizeExchangeRateResponse,
  readCurrencyPreference,
  readExchangeRateCache,
  toMinorUnits,
  writeCurrencyPreference,
  writeExchangeRateCache,
} from './currency.js';

const ratesFixture = {
  USD: 1,
  INR: 80,
  EUR: 0.9,
  GBP: 0.8,
  AED: 3.67,
  CAD: 1.4,
  AUD: 1.5,
};

const createStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
};

test('exposes all requested currencies and keeps USD as the original pricing currency', () => {
  assert.deepEqual(
    SUPPORTED_CURRENCIES.map(({ code }) => code),
    ['INR', 'USD', 'EUR', 'GBP', 'AED', 'CAD', 'AUD']
  );
  assert.equal(DEFAULT_CURRENCY, 'USD');
});

test('converts from and to USD rates without mutating the source amount', () => {
  assert.equal(convertCurrency(100, 'USD', 'INR', ratesFixture), 8000);
  assert.equal(convertCurrency(80, 'INR', 'EUR', ratesFixture), 0.9);
  assert.equal(convertCurrency(100, 'USD', 'USD', ratesFixture), 100);
  assert.equal(convertCurrency(100, 'USD', 'AED', undefined), null);
});

test('formats amounts with Intl currency rules and falls back for invalid currency codes', () => {
  assert.equal(formatCurrency(1234.5, 'USD', 'en-US'), '$1,234.50 USD');
  assert.equal(formatCurrency(1234.5, 'INR', 'en-US'), '₹1,234.50 INR');
  assert.equal(formatCurrency(1234.5, 'EUR', 'en-US'), '€1,234.50 EUR');
  assert.equal(formatCurrency(1234.5, 'GBP', 'en-US'), '£1,234.50 GBP');
  assert.equal(formatCurrency(1234.5, 'AED', 'en-US'), 'د.إ 1,234.50 AED');
  assert.equal(formatCurrency(1234.5, 'CAD', 'en-US'), 'C$1,234.50 CAD');
  assert.equal(formatCurrency(1234.5, 'AUD', 'en-US'), 'A$1,234.50 AUD');
  assert.equal(formatCurrency(12.5, 'INVALID', 'en-US'), '12.50 INVALID');
});

test('normalizes provider rates only when all supported currency rates are available', () => {
  const response = normalizeExchangeRateResponse({
    result: 'success',
    base_code: 'USD',
    time_last_update_utc: 'Tue, 14 Nov 2023 00:00:00 +0000',
    time_next_update_unix: 1700040000,
    rates: ratesFixture,
  }, 1700000000000);

  assert.deepEqual(response.rates, ratesFixture);
  assert.equal(response.updatedAt, Date.parse('Tue, 14 Nov 2023 00:00:00 +0000'));
  assert.equal(response.expiresAt, 1700040000000);
  assert.throws(() => normalizeExchangeRateResponse({
    result: 'success',
    base_code: 'USD',
    rates: { ...ratesFixture, AED: undefined },
  }));
});

test('persists a validated currency preference and caches rates with freshness metadata', () => {
  const storage = createStorage();
  assert.equal(writeCurrencyPreference(storage, 'AED'), true);
  assert.equal(storage.getItem(CURRENCY_STORAGE_KEY), 'AED');
  assert.equal(readCurrencyPreference(storage), 'AED');
  assert.equal(writeCurrencyPreference(storage, 'JPY'), false);

  const cachedRates = {
    base: 'USD',
    rates: ratesFixture,
    updatedAt: 1000,
    expiresAt: 5000,
  };
  assert.equal(writeExchangeRateCache(storage, cachedRates), true);
  assert.equal(storage.getItem(EXCHANGE_RATE_STORAGE_KEY) !== null, true);
  assert.equal(readExchangeRateCache(storage, 4000).isFresh, true);
  assert.equal(readExchangeRateCache(storage, 5000).isFresh, false);
});

test('rejects minor-unit amounts for unsupported or invalid currencies', () => {
  assert.equal(toMinorUnits(1000, 'jpy'), null);
  assert.equal(toMinorUnits(10.005, 'usd'), null);
  assert.equal(toMinorUnits(-50, 'inr'), null);
  assert.equal(toMinorUnits('not-an-amount', 'usd'), null);
  assert.equal(toMinorUnits(100, 'XXX'), null);
  assert.equal(toMinorUnits(100, 'inr'), 10000);
});
