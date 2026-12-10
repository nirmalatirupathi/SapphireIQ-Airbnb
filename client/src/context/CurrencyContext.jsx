import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  convertCurrency,
  normalizeExchangeRateResponse,
  readCurrencyPreference,
  readExchangeRateCache,
  writeCurrencyPreference,
  writeExchangeRateCache,
} from '../lib/currency';

const CurrencyContext = createContext(null);
const RATE_ENDPOINT = 'https://open.er-api.com/v6/latest/USD';

export const CurrencyProvider = ({ children }) => {
  const [currency, setCurrencyState] = useState(() =>
    readCurrencyPreference(window.localStorage)
  );
  const [rateData, setRateData] = useState(null);
  const [rateStatus, setRateStatus] = useState('loading');

  useEffect(() => {
    const cached = readExchangeRateCache(window.localStorage);
    if (cached) {
      setRateData(cached);
      setRateStatus(cached.isFresh ? 'cached' : 'loading');
      if (cached.isFresh) return undefined;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    const loadRates = async () => {
      try {
        const response = await fetch(RATE_ENDPOINT, { signal: controller.signal });
        if (!response.ok) throw new Error(`Rate request failed with ${response.status}`);
        const normalized = normalizeExchangeRateResponse(await response.json());
        writeExchangeRateCache(window.localStorage, normalized);
        setRateData({ ...normalized, isFresh: true });
        setRateStatus('live');
      } catch {
        setRateStatus(cached ? 'stale' : 'unavailable');
      } finally {
        window.clearTimeout(timeout);
      }
    };

    loadRates();
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, []);

  const setCurrency = (nextCurrency) => {
    if (!SUPPORTED_CURRENCIES.some(({ code }) => code === nextCurrency)) return;
    writeCurrencyPreference(window.localStorage, nextCurrency);
    setCurrencyState(nextCurrency);
  };

  const value = useMemo(() => ({
    currency,
    setCurrency,
    currencies: SUPPORTED_CURRENCIES,
    rates: rateData?.rates || { [DEFAULT_CURRENCY]: 1 },
    rateStatus,
    rateUpdatedAt: rateData?.updatedAt || null,
    convert: (amount, fromCurrency, toCurrency = currency) =>
      convertCurrency(amount, fromCurrency, toCurrency, rateData?.rates),
  }), [currency, rateData, rateStatus]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within CurrencyProvider');
  return context;
};
