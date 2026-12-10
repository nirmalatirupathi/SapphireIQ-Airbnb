export const SUPPORTED_CURRENCIES = Object.freeze([
  'inr',
  'usd',
  'eur',
  'gbp',
  'aed',
  'cad',
  'aud',
]);

const CURRENCY_SET = new Set(SUPPORTED_CURRENCIES);
const CURRENCY_MINOR_UNITS = Object.freeze({
  inr: 2,
  usd: 2,
  eur: 2,
  gbp: 2,
  aed: 2,
  cad: 2,
  aud: 2,
});

export const normalizeCurrency = (value) =>
  typeof value === 'string' ? value.trim().toLowerCase() : null;

export const isSupportedCurrency = (value) =>
  CURRENCY_SET.has(normalizeCurrency(value));

export const toMinorUnits = (amount, currency) => {
  const code = normalizeCurrency(currency);
  const value = Number(amount);
  const digits = CURRENCY_MINOR_UNITS[code];
  if (!Number.isFinite(value) || !Number.isInteger(digits) || value < 0) {
    return null;
  }
  const multiplier = 10 ** digits;
  const minorUnits = Math.round(value * multiplier);
  if (
    !Number.isSafeInteger(minorUnits) ||
    Math.abs(value * multiplier - minorUnits) > 1e-7
  ) {
    return null;
  }
  return minorUnits;
};

export const fromMinorUnits = (minorUnits, currency) => {
  const code = normalizeCurrency(currency);
  const digits = CURRENCY_MINOR_UNITS[code];
  if (!Number.isSafeInteger(minorUnits) || !Number.isInteger(digits)) return null;
  return minorUnits / (10 ** digits);
};

export const calculatePriceBreakdown = ({
  pricePerNight,
  nights,
  cleaningFee,
  serviceFee,
  currency,
}) => {
  const nightlyMinor = toMinorUnits(pricePerNight, currency);
  const cleaningMinor = toMinorUnits(cleaningFee, currency);
  const serviceMinor = toMinorUnits(serviceFee, currency);
  if (
    !Number.isSafeInteger(nights) ||
    nights < 1 ||
    nightlyMinor === null ||
    cleaningMinor === null ||
    serviceMinor === null
  ) {
    return null;
  }

  const subtotalMinor = nightlyMinor * nights;
  const totalMinor = subtotalMinor + cleaningMinor + serviceMinor;
  if (
    !Number.isSafeInteger(subtotalMinor) ||
    !Number.isSafeInteger(totalMinor) ||
    totalMinor <= 0
  ) {
    return null;
  }

  return {
    pricePerNight: fromMinorUnits(nightlyMinor, currency),
    subtotal: fromMinorUnits(subtotalMinor, currency),
    cleaningFee: fromMinorUnits(cleaningMinor, currency),
    serviceFee: fromMinorUnits(serviceMinor, currency),
    totalPrice: fromMinorUnits(totalMinor, currency),
    totalMinor,
  };
};
