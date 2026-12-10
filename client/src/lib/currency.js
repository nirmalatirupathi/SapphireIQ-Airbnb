export const DEFAULT_CURRENCY = 'USD';
export const CURRENCY_STORAGE_KEY = 'sapphireiq_currency';
export const EXCHANGE_RATE_STORAGE_KEY = 'sapphireiq_exchange_rates_v1';

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', name: 'Indian Rupee' },
  { code: 'USD', name: 'US Dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'AED', name: 'UAE Dirham' },
  { code: 'CAD', name: 'Canadian Dollar' },
  { code: 'AUD', name: 'Australian Dollar' },
];
export const CURRENCY_SYMBOLS = Object.freeze({
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'د.إ ',
  CAD: 'C$',
  AUD: 'A$',
});

const SUPPORTED_CODES = new Set(SUPPORTED_CURRENCIES.map(({ code }) => code));
const MAX_RATE_CACHE_AGE_MS = 26 * 60 * 60 * 1000;

export const formatCurrency = (amount, currency = DEFAULT_CURRENCY, locale) => {
  const value = Number(amount);
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  if (!Number.isFinite(value)) return `${code} —`;

  try {
    const formattedNumber = new Intl.NumberFormat(
      locale || (code === 'INR' ? 'en-IN' : 'en-US'),
      {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      }
    ).format(value);
    const symbol = CURRENCY_SYMBOLS[code];
    return symbol ? `${symbol}${formattedNumber} ${code}` : `${formattedNumber} ${code}`;
  } catch {
    return `${value.toFixed(2)} ${code}`;
  }
};

export const convertCurrency = (amount, fromCurrency, toCurrency, rates) => {
  const value = Number(amount);
  const from = String(fromCurrency || DEFAULT_CURRENCY).toUpperCase();
  const to = String(toCurrency || DEFAULT_CURRENCY).toUpperCase();
  if (!Number.isFinite(value)) return null;
  if (from === to) return value;

  const fromRate = from === DEFAULT_CURRENCY ? 1 : Number(rates?.[from]);
  const toRate = to === DEFAULT_CURRENCY ? 1 : Number(rates?.[to]);
  if (
    !Number.isFinite(fromRate) ||
    fromRate <= 0 ||
    !Number.isFinite(toRate) ||
    toRate <= 0
  ) {
    return null;
  }
  return (value / fromRate) * toRate;
};

export const toMinorUnits = (amount, currency) => {
  const value = Number(amount);
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  if (!Number.isFinite(value) || !SUPPORTED_CODES.has(code) || value < 0) return null;
  const minorUnits = Math.round(value * 100);
  return Number.isSafeInteger(minorUnits) &&
    Math.abs(value * 100 - minorUnits) <= 1e-7
    ? minorUnits
    : null;
};

export const fromMinorUnits = (amount, currency) => {
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  return Number.isSafeInteger(amount) && SUPPORTED_CODES.has(code)
    ? amount / 100
    : null;
};

export const normalizeExchangeRateResponse = (payload, now = Date.now()) => {
  if (payload?.result !== 'success' || payload.base_code !== DEFAULT_CURRENCY) {
    throw new Error('Exchange-rate provider returned an invalid response');
  }

  const rates = {};
  for (const { code } of SUPPORTED_CURRENCIES) {
    const rate = code === DEFAULT_CURRENCY ? 1 : Number(payload.rates?.[code]);
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Exchange-rate response is missing ${code}`);
    }
    rates[code] = rate;
  }

  const providerUpdatedAt = Date.parse(payload.time_last_update_utc || '');
  const providerExpiresAt = Number(payload.time_next_update_unix) * 1000;
  const updatedAt = Number.isFinite(providerUpdatedAt) ? providerUpdatedAt : now;
  return {
    base: DEFAULT_CURRENCY,
    rates,
    updatedAt,
    expiresAt: Number.isFinite(providerExpiresAt) && providerExpiresAt > now
      ? Math.min(providerExpiresAt, now + MAX_RATE_CACHE_AGE_MS)
      : now,
  };
};

export const readExchangeRateCache = (storage, now = Date.now()) => {
  try {
    const cached = JSON.parse(storage.getItem(EXCHANGE_RATE_STORAGE_KEY) || 'null');
    if (cached?.base !== DEFAULT_CURRENCY || !cached.rates) return null;

    const rates = {};
    for (const code of SUPPORTED_CODES) {
      const rate = Number(cached.rates[code]);
      if (!Number.isFinite(rate) || rate <= 0) return null;
      rates[code] = rate;
    }
    if (rates[DEFAULT_CURRENCY] !== 1) return null;

    const updatedAt = Number(cached.updatedAt);
    const expiresAt = Number(cached.expiresAt);
    if (
      !Number.isFinite(updatedAt) ||
      !Number.isFinite(expiresAt) ||
      !Number.isFinite(new Date(updatedAt).getTime()) ||
      !Number.isFinite(new Date(expiresAt).getTime()) ||
      updatedAt > now + 5 * 60 * 1000 ||
      expiresAt < updatedAt ||
      expiresAt - updatedAt > MAX_RATE_CACHE_AGE_MS
    ) {
      return null;
    }
    return {
      base: DEFAULT_CURRENCY,
      rates,
      updatedAt,
      expiresAt,
      isFresh: expiresAt > now,
    };
  } catch {
    return null;
  }
};

export const writeExchangeRateCache = (storage, rates) => {
  try {
    storage.setItem(EXCHANGE_RATE_STORAGE_KEY, JSON.stringify(rates));
  } catch {
    return false;
  }
  return true;
};

export const readCurrencyPreference = (storage) => {
  try {
    const code = storage.getItem(CURRENCY_STORAGE_KEY);
    return SUPPORTED_CODES.has(code) ? code : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
};

export const writeCurrencyPreference = (storage, code) => {
  if (!SUPPORTED_CODES.has(code)) return false;
  try {
    storage.setItem(CURRENCY_STORAGE_KEY, code);
  } catch {
    return false;
  }
  return true;
};
