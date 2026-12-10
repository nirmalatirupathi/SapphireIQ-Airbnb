import {
  calculatePriceBreakdown,
  fromMinorUnits,
  isSupportedCurrency,
  toMinorUnits,
} from '../utils/money.js';

describe('currency minor-unit arithmetic', () => {
  test.each(['inr', 'usd', 'eur', 'gbp', 'aed', 'cad', 'aud'])(
    'supports two-decimal Stripe amounts for %s',
    (currency) => {
      expect(isSupportedCurrency(currency)).toBe(true);
      expect(toMinorUnits(125.45, currency)).toBe(12545);
      expect(fromMinorUnits(12545, currency)).toBe(125.45);
    }
  );

  test('rejects unsupported, invalid, negative, and over-precision values', () => {
    expect(isSupportedCurrency('jpy')).toBe(false);
    expect(toMinorUnits(12.345, 'usd')).toBeNull();
    expect(toMinorUnits(Number.NaN, 'usd')).toBeNull();
    expect(toMinorUnits(-1, 'usd')).toBeNull();
    expect(toMinorUnits(Number.MAX_SAFE_INTEGER, 'usd')).toBeNull();
  });

  test('calculates nights and fees in minor units without floating-point drift', () => {
    expect(calculatePriceBreakdown({
      pricePerNight: 19.99,
      nights: 3,
      cleaningFee: 4.5,
      serviceFee: 1.25,
      currency: 'eur',
    })).toEqual({
      pricePerNight: 19.99,
      subtotal: 59.97,
      cleaningFee: 4.5,
      serviceFee: 1.25,
      totalPrice: 65.72,
      totalMinor: 6572,
    });
  });

  test('rejects zero totals and unsafe totals before creating a payment', () => {
    expect(calculatePriceBreakdown({
      pricePerNight: 0,
      nights: 1,
      cleaningFee: 0,
      serviceFee: 0,
      currency: 'usd',
    })).toBeNull();
    expect(calculatePriceBreakdown({
      pricePerNight: Number.MAX_SAFE_INTEGER,
      nights: 2,
      cleaningFee: 0,
      serviceFee: 0,
      currency: 'usd',
    })).toBeNull();
  });
});
