import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { AdminPagination } from '../components/AdminPagination';
import { formatCurrency } from '../lib/currency';

const paymentStatuses = [
  'pending',
  'succeeded',
  'failed',
  'refunded',
  'cancelled',
  'expired',
  'refund_pending',
];

const formatDateTime = (value) => (
  value ? new Date(value).toLocaleString() : '—'
);

export const AdminPayments = () => {
  const { user } = useAuth();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [currencyInput, setCurrencyInput] = useState('');
  const [currency, setCurrency] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const params = { page, limit: 25, sort, order };
      if (search) params.search = search;
      if (status !== 'all') params.status = status;
      if (currency) params.currency = currency;
      if (createdFrom) params.createdFrom = createdFrom;
      if (createdTo) params.createdTo = createdTo;

      try {
        const response = await api.get('/admin/payments', { params });
        if (!active) return;
        setPayments(response.data || []);
        setTotalPages(Number(response.headers['x-total-pages']) || 0);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message ||
          'Unable to load payment history. Please retry.';
        setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };
    if (user) load();
    return () => { active = false; };
  }, [user, page, search, status, currency, createdFrom, createdTo, sort, order, reloadCount]);

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Payment oversight</h1>
        <p className="text-gray-600 mb-8">
          Read-only payment history. Differences from booking payment status are flagged for investigation.
        </p>

        <form
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          onSubmit={applySearch}
        >
          <label className="text-sm font-medium text-gray-700">
            Search payment, booking, guest, or listing
            <div className="flex gap-2 mt-1">
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="input-field min-w-0 flex-1"
                placeholder="Payment/booking ID, guest, listing, currency, or status"
              />
              <button type="submit" className="btn-primary">Search</button>
            </div>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Payment status
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            >
              <option value="all">All payment statuses</option>
              {paymentStatuses.map((value) => (
                <option key={value} value={value}>{value.replace('_', ' ')}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Currency
            <input
              type="text"
              maxLength={3}
              value={currencyInput}
              onChange={(event) => setCurrencyInput(event.target.value.replace(/[^a-z]/gi, '').slice(0, 3))}
              onBlur={() => {
                setCurrency(currencyInput.trim().toLowerCase());
                setPage(1);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  setCurrency(currencyInput.trim().toLowerCase());
                  setPage(1);
                }
              }}
              className="input-field mt-1 w-full"
              placeholder="Any currency"
              aria-describedby="payment-currency-help"
            />
            <span id="payment-currency-help" className="text-xs text-gray-500">
              Use a three-letter currency code.
            </span>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Payment created from
            <input
              type="date"
              value={createdFrom}
              onChange={(event) => {
                setCreatedFrom(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            />
          </label>

          <label className="text-sm font-medium text-gray-700">
            Payment created through
            <input
              type="date"
              value={createdTo}
              onChange={(event) => {
                setCreatedTo(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            />
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort by
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            >
              <option value="createdAt">Payment created</option>
              <option value="amount">Amount</option>
              <option value="status">Status</option>
              <option value="currency">Currency</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort direction
            <select
              value={order}
              onChange={(event) => {
                setOrder(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>
        </form>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-x-auto">
          {error ? (
            <div role="alert" className="p-8 text-center">
              <p className="text-red-700 mb-4">{error}</p>
              <button
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
                className="btn-outline"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="p-12 text-center text-gray-500">Loading payment history...</div>
          ) : payments.length === 0 ? (
            <div className="p-12 text-center text-gray-600">
              No payments match these filters.
            </div>
          ) : (
            <>
              <table className="w-full text-left min-w-[1000px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Amount</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Payment status</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Booking status</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Booking / listing</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Guest</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Created</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.map((payment) => {
                    const booking = payment.booking || {};
                    return (
                      <tr
                        key={payment._id}
                        className={payment.statusMismatch ? 'bg-amber-50' : 'hover:bg-gray-50'}
                      >
                        <td className="px-5 py-4 text-sm font-medium text-gray-900">
                          {formatCurrency(payment.amount, payment.currency)}
                        </td>
                        <td className="px-5 py-4">
                          <span className="px-2 py-1 rounded-full text-xs font-medium bg-sapphire-50 text-sapphire-700">
                            {payment.status}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          {payment.statusMismatch ? (
                            <span className="text-xs font-medium text-amber-800">
                              Investigate mismatch: {payment.bookingPaymentStatus || 'booking unavailable'}
                            </span>
                          ) : (
                            <span className="text-sm text-gray-700">
                              {payment.bookingPaymentStatus}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <p className="text-sm font-medium text-gray-900">
                            {booking.listing?.title || 'Booking unavailable'}
                          </p>
                          <p className="text-xs text-gray-500">
                            {booking._id ? `Booking ${booking._id}` : 'No related booking'}
                            {booking.checkIn && ` · ${new Date(booking.checkIn).toLocaleDateString()}`}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="text-sm text-gray-900">{booking.guest?.name || '—'}</p>
                          <p className="text-xs text-gray-500">{booking.guest?.email || ''}</p>
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700">
                          {formatDateTime(payment.createdAt)}
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700">
                          {formatDateTime(payment.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <AdminPagination page={page} totalPages={totalPages} onPageChange={setPage} />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
