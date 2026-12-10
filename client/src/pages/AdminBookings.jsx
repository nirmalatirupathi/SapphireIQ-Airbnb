import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { AdminPagination } from '../components/AdminPagination';
import { CurrencyAmount } from '../components/CurrencyAmount';

const initialFilters = {
  status: 'all',
  paymentStatus: 'all',
  checkInFrom: '',
  checkInTo: '',
};

const bookingStatuses = [
  'pending',
  'confirmed',
  'cancelling',
  'cancelled',
  'completed',
  'rejected',
];

const paymentStatuses = [
  'unpaid',
  'paid',
  'refunded',
  'failed',
  'expired',
  'cancelled',
  'refund_pending',
];

const formatDate = (value) => (
  value ? new Date(value).toLocaleDateString() : '—'
);

export const AdminBookings = () => {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(initialFilters);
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
      Object.entries(filters).forEach(([key, value]) => {
        if (value && value !== 'all') params[key] = value;
      });

      try {
        const response = await api.get('/admin/bookings', { params });
        if (!active) return;
        setBookings(response.data || []);
        setTotalPages(Number(response.headers['x-total-pages']) || 0);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message ||
          'Unable to load bookings. Please retry.';
        setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };
    if (user) load();
    return () => { active = false; };
  }, [user, page, search, filters, sort, order, reloadCount]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Booking oversight</h1>
        <p className="text-gray-600 mb-8">
          Booking status and payment status are shown separately. This page is read-only.
        </p>

        <form
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <label className="text-sm font-medium text-gray-700">
            Search booking, guest, or listing
            <div className="flex gap-2 mt-1">
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="input-field min-w-0 flex-1"
                placeholder="ID, guest name/email, listing, or city"
              />
              <button type="submit" className="btn-primary">Search</button>
            </div>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Booking status
            <select
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">All booking statuses</option>
              {bookingStatuses.map((status) => (
                <option key={status} value={status}>{status.replace('_', ' ')}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Payment status
            <select
              value={filters.paymentStatus}
              onChange={(event) => updateFilter('paymentStatus', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">All payment statuses</option>
              {paymentStatuses.map((status) => (
                <option key={status} value={status}>{status.replace('_', ' ')}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Check-in from
            <input
              type="date"
              value={filters.checkInFrom}
              onChange={(event) => updateFilter('checkInFrom', event.target.value)}
              className="input-field mt-1 w-full"
            />
          </label>

          <label className="text-sm font-medium text-gray-700">
            Check-in through
            <input
              type="date"
              value={filters.checkInTo}
              onChange={(event) => updateFilter('checkInTo', event.target.value)}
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
              <option value="createdAt">Booking created</option>
              <option value="checkIn">Check-in</option>
              <option value="checkOut">Check-out</option>
              <option value="totalPrice">Total amount</option>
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
            <div className="p-12 text-center text-gray-500">Loading bookings...</div>
          ) : bookings.length === 0 ? (
            <div className="p-12 text-center text-gray-600">
              No bookings match these filters.
            </div>
          ) : (
            <>
              <table className="w-full text-left min-w-[900px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Listing</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Guest</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Stay dates</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Guests</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Booking status</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Payment status</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {bookings.map((booking) => (
                    <tr key={booking._id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <p className="font-medium text-sm text-gray-900">
                          {booking.listing?.title || 'Listing unavailable'}
                        </p>
                        <p className="text-xs text-gray-500">{booking.listing?.city || ''}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm text-gray-900">{booking.guest?.name || 'Guest unavailable'}</p>
                        <p className="text-xs text-gray-500">{booking.guest?.email || ''}</p>
                      </td>
                      <td className="px-5 py-4 text-sm text-gray-700">
                        <p>{formatDate(booking.checkIn)} – {formatDate(booking.checkOut)}</p>
                        <p className="text-xs text-gray-500">{booking.nights} nights</p>
                      </td>
                      <td className="px-5 py-4 text-sm text-gray-700">{booking.guests}</td>
                      <td className="px-5 py-4">
                        <span className="px-2 py-1 rounded-full text-xs font-medium bg-sapphire-50 text-sapphire-700">
                          {booking.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded'
                            ? 'bg-green-100 text-green-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {booking.paymentStatus}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-sm font-medium text-gray-900">
                        <CurrencyAmount amount={booking.totalPrice} sourceCurrency={booking.currency || 'USD'} showOriginal />
                      </td>
                    </tr>
                  ))}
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
