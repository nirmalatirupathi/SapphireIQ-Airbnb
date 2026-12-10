import { useCurrency } from '../context/CurrencyContext';

export const CurrencySelector = ({ compact = false }) => {
  const { currency, setCurrency, currencies, rateStatus, rateUpdatedAt } = useCurrency();
  const rateMessage = currency !== 'USD' && (
    rateStatus === 'unavailable'
      ? 'Rates unavailable; prices are shown in USD.'
      : rateStatus === 'stale'
        ? `Using saved rates from ${new Date(rateUpdatedAt).toLocaleDateString()}.`
        : rateStatus === 'loading'
          ? 'Loading exchange rates…'
          : `Rates updated ${rateUpdatedAt ? new Date(rateUpdatedAt).toLocaleDateString() : 'recently'}.`
  );

  return (
    <label className={`flex ${compact ? 'w-full' : 'items-center'} gap-2 text-sm text-gray-700`}>
      <span className={compact ? 'font-medium' : 'sr-only'}>Display currency</span>
      <select
        aria-label="Display currency"
        value={currency}
        onChange={(event) => setCurrency(event.target.value)}
        className={`rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm ${compact ? 'w-full' : ''}`}
      >
        {currencies.map(({ code, name }) => (
          <option key={code} value={code}>{code} — {name}</option>
        ))}
      </select>
      {rateMessage && (
        <span className={compact ? 'block text-xs text-gray-500' : 'max-w-36 text-xs leading-tight text-gray-500'} role="status">
          {rateMessage}
        </span>
      )}
    </label>
  );
};
