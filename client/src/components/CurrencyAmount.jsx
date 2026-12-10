import { formatCurrency } from '../lib/currency';
import { useCurrency } from '../context/CurrencyContext';

export const CurrencyAmount = ({
  amount,
  sourceCurrency = 'USD',
  showOriginal = false,
  className = '',
}) => {
  const { currency, convert } = useCurrency();
  const converted = convert(amount, sourceCurrency, currency);
  const displayCurrency = converted === null ? sourceCurrency : currency;
  const displayAmount = converted === null ? amount : converted;
  const isConverted = displayCurrency !== sourceCurrency;

  return (
    <span
      className={className}
      title={isConverted ? `Original price: ${formatCurrency(amount, sourceCurrency)}` : undefined}
    >
      <span>{isConverted ? '≈ ' : ''}{formatCurrency(displayAmount, displayCurrency)}</span>
      {showOriginal && isConverted && (
        <span className="block text-xs font-normal text-gray-500">
          Original: {formatCurrency(amount, sourceCurrency)}
        </span>
      )}
    </span>
  );
};
