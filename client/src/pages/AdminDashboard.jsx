import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  CreditCard,
  Home,
  Shield,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatCurrency } from '../lib/currency';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import {
  buildAdminAnalyticsParams,
  getAdminAnalyticsTrend,
  getDefaultAnalyticsRange,
} from './adminAnalytics.js';

const trendMetrics = [
  { key: 'newBookings', label: 'New bookings' },
  { key: 'newUsers', label: 'New users' },
  { key: 'newHosts', label: 'New hosts' },
  { key: 'newListings', label: 'New listings' },
  { key: 'paymentRecordsCreated', label: 'Payment records created' },
  { key: 'newReviews', label: 'New reviews' },
  { key: 'currentlyPaidBookingValue', label: 'Currently paid booking value (USD)' },
];

const initialDateRange = getDefaultAnalyticsRange();

const formatStatus = (status) => status.replace(/_/g, ' ');

const hasActivity = (analytics) => (
  analytics.users.newUsers > 0 ||
  analytics.listings.created > 0 ||
  analytics.bookings.created > 0 ||
  analytics.payments.recordsCreated > 0 ||
  analytics.reviews.created > 0
);

export const AdminDashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [dateRange, setDateRange] = useState(initialDateRange);
  const [interval, setInterval] = useState('daily');
  const [query, setQuery] = useState(() => ({
    ...initialDateRange,
    interval: 'daily',
  }));
  const [trendMetric, setTrendMetric] = useState('newBookings');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [statsResponse, analyticsResponse] = await Promise.all([
          api.get('/admin/stats'),
          api.get('/admin/analytics', {
            params: buildAdminAnalyticsParams(query),
          }),
        ]);
        if (!active) return;
        setStats(statsResponse.data);
        setAnalytics(analyticsResponse.data);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message ||
          'Unable to load dashboard analytics. Please retry.';
        setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };

    if (user) {
      load();
    } else {
      setLoading(false);
    }

    return () => { active = false; };
  }, [user, query, reloadCount]);

  const applyDateRange = (event) => {
    event.preventDefault();
    setFilterError('');

    if (!dateRange.from || !dateRange.to) {
      setFilterError('Choose both a start and end date.');
      return;
    }

    const from = new Date(`${dateRange.from}T00:00:00.000Z`);
    const to = new Date(`${dateRange.to}T00:00:00.000Z`);
    const dayCount = (to.getTime() - from.getTime()) / 86400000 + 1;
    if (!Number.isInteger(dayCount) || dayCount <= 0) {
      setFilterError('The start date must be on or before the end date.');
      return;
    }
    if (dayCount > 366) {
      setFilterError('Choose a date range of no more than 366 days.');
      return;
    }

    setQuery({ ...dateRange, interval });
  };

  const timeSeries = analytics?.timeSeries || [];
  const trendSeries = getAdminAnalyticsTrend(timeSeries, trendMetric);
  const maxTrendValue = Math.max(0, ...trendSeries.map(({ value }) => value));
  const trendLabel = trendMetrics.find(({ key }) => key === trendMetric)?.label || 'Activity';
  const selectedRange = analytics?.range;
  const allTimeStats = [
    { label: 'Total users', value: stats?.totalUsers, icon: <Users size={24} />, color: 'bg-blue-50 text-blue-600' },
    { label: 'Total hosts', value: stats?.totalHosts, icon: <Shield size={24} />, color: 'bg-sapphire-50 text-sapphire-600' },
    { label: 'Listings', value: stats?.totalListings, icon: <Home size={24} />, color: 'bg-green-50 text-green-600' },
    { label: 'Approved listings', value: stats?.approvedListings, icon: <Home size={24} />, color: 'bg-green-50 text-green-600' },
    { label: 'Bookings', value: stats?.totalBookings, icon: <Calendar size={24} />, color: 'bg-purple-50 text-purple-600' },
    {
      label: 'Currently paid booking value (USD, all time)',
      value: formatCurrency(stats?.totalRevenue, 'USD'),
      icon: <CreditCard size={24} />,
      color: 'bg-orange-50 text-orange-600',
    },
  ];

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Admin Dashboard</h1>
            <p className="text-gray-600">Platform overview and management</p>
          </div>
          <Link to="/admin/users" className="btn-outline flex items-center gap-2">Manage users</Link>
        </div>

        <section className="mb-8">
          <h2 className="text-xl font-bold text-gray-900 mb-4">All-time platform totals</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {allTimeStats.map((stat) => (
              <div key={stat.label} className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm text-gray-500 uppercase font-semibold">{stat.label}</p>
                    <p className="text-2xl font-bold text-gray-900">{stat.value ?? '—'}</p>
                  </div>
                  <div className={`w-10 h-10 shrink-0 rounded-xl ${stat.color} flex items-center justify-center`}>
                    {stat.icon}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 mb-8">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-gray-900">Date-range analytics</h2>
            <p className="text-sm text-gray-600">
              Metrics use UTC creation dates. Payment statuses below are current snapshots, not historical payment events.
            </p>
          </div>
          <form onSubmit={applyDateRange} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <label className="text-sm font-medium text-gray-700">
              From (UTC)
              <input
                type="date"
                required
                value={dateRange.from}
                onChange={(event) => setDateRange((range) => ({ ...range, from: event.target.value }))}
                className="input-field mt-1 w-full"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Through (UTC)
              <input
                type="date"
                required
                value={dateRange.to}
                onChange={(event) => setDateRange((range) => ({ ...range, to: event.target.value }))}
                className="input-field mt-1 w-full"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Trend interval
              <select
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
                className="input-field mt-1 w-full"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <button type="submit" className="btn-primary flex items-center justify-center gap-2">
              <TrendingUp size={18} />
              Apply range
            </button>
          </form>
          {filterError && <p role="alert" className="mt-3 text-sm text-red-700">{filterError}</p>}

          {loading ? (
            <div role="status" className="py-12 text-center text-gray-600">
              Loading dashboard analytics...
            </div>
          ) : error ? (
            <div role="alert" className="mt-6 rounded-xl bg-red-50 p-6 text-center">
              <p className="text-red-800 mb-4">{error}</p>
              <button
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
                className="btn-outline"
              >
                Retry
              </button>
            </div>
          ) : analytics && stats ? (
            <div className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="font-bold text-gray-900">
                  {selectedRange?.from} to {selectedRange?.to} (UTC)
                </h3>
                <span className="text-sm text-gray-500">
                  {selectedRange?.interval} · Snapshot as of {new Date(analytics.asOf).toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                {[
                  { label: 'New users', value: analytics.users.newUsers, icon: <Users size={21} /> },
                  { label: 'New hosts', value: analytics.users.newHosts, icon: <Shield size={21} /> },
                  { label: 'Listings created', value: analytics.listings.created, icon: <Home size={21} /> },
                  { label: 'Bookings created', value: analytics.bookings.created, icon: <Calendar size={21} /> },
                  { label: 'Reviews created', value: analytics.reviews.created, icon: <Star size={21} /> },
                  {
                    label: 'Gross paid booking value',
                    value: formatCurrency(
                      analytics.financials.grossPaidBookingValue.amount,
                      analytics.financials.grossPaidBookingValue.currency
                    ),
                    icon: <CreditCard size={21} />,
                    detail: 'Selected-range bookings currently marked paid',
                  },
                  {
                    label: 'Platform revenue',
                    value: 'Not Tracked',
                    icon: <CreditCard size={21} />,
                    detail: 'No accounting ledger is available; service fees are not treated as revenue.',
                  },
                ].map((metric) => (
                  <div key={metric.label} className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-gray-600">{metric.label}</p>
                      <span className="text-sapphire-600">{metric.icon}</span>
                    </div>
                    <p className="mt-2 text-xl font-bold text-gray-900">{metric.value}</p>
                    {metric.detail && <p className="mt-1 text-xs text-gray-500">{metric.detail}</p>}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                <section className="rounded-xl border border-gray-100 p-5">
                  <h3 className="font-bold text-gray-900 mb-1">Booking status breakdown</h3>
                  <p className="text-xs text-gray-500 mb-4">Current booking states for bookings created in this range.</p>
                  {Object.keys(analytics.bookings.currentStatusSnapshot.bookingStatuses).length ? (
                    <div className="space-y-2">
                      {Object.entries(analytics.bookings.currentStatusSnapshot.bookingStatuses).map(([status, count]) => (
                        <div key={status} className="flex justify-between gap-4 text-sm">
                          <span className="capitalize text-gray-700">{formatStatus(status)}</span>
                          <span className="font-semibold text-gray-900">{count.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-sm text-gray-500">No bookings in this range.</p>}
                </section>

                <section className="rounded-xl border border-gray-100 p-5">
                  <h3 className="font-bold text-gray-900 mb-1">Booking payment status breakdown</h3>
                  <p className="text-xs text-gray-500 mb-4">Current payment states on bookings in this range.</p>
                  {Object.keys(analytics.bookings.currentStatusSnapshot.paymentStatuses).length ? (
                    <div className="space-y-2">
                      {Object.entries(analytics.bookings.currentStatusSnapshot.paymentStatuses).map(([status, count]) => (
                        <div key={status} className="flex justify-between gap-4 text-sm">
                          <span className="capitalize text-gray-700">{formatStatus(status)}</span>
                          <span className="font-semibold text-gray-900">{count.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-sm text-gray-500">No booking payment states in this range.</p>}
                </section>
              </div>

              <section className="rounded-xl border border-gray-100 p-5 mb-6">
                <h3 className="font-bold text-gray-900 mb-1">Payment record status and amounts</h3>
                <p className="text-xs text-gray-500 mb-4">
                  Current status of payment records created during this range; amounts are separated by currency.
                </p>
                {analytics.payments.currentStatusSnapshot.byCurrencyAndStatus.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {analytics.payments.currentStatusSnapshot.byCurrencyAndStatus.map((paymentGroup) => (
                      <div
                        key={`${paymentGroup.currency}-${paymentGroup.status}`}
                        className="bg-gray-50 rounded-lg p-3 text-sm"
                      >
                        <p className="font-semibold text-gray-900 capitalize">
                          {paymentGroup.currency} · {formatStatus(paymentGroup.status)}
                        </p>
                        <p className="text-gray-600">
                          {paymentGroup.count.toLocaleString()} records · {formatCurrency(paymentGroup.amount, paymentGroup.currency)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-gray-500">No payment records were created in this range.</p>}
              </section>

              <section className="rounded-xl border border-gray-100 p-5">
                <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-bold text-gray-900">Activity trend</h3>
                    <p className="text-xs text-gray-500">{trendLabel}</p>
                  </div>
                  <label className="text-sm font-medium text-gray-700">
                    Metric
                    <select
                      value={trendMetric}
                      onChange={(event) => setTrendMetric(event.target.value)}
                      className="input-field ml-2"
                    >
                      {trendMetrics.map((metric) => (
                        <option key={metric.key} value={metric.key}>{metric.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {!hasActivity(analytics) || maxTrendValue === 0 ? (
                  <div className="py-10 text-center text-sm text-gray-500">
                    No {trendLabel.toLowerCase()} activity recorded for the selected range.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <div
                      className="flex h-64 min-w-full items-end gap-1 border-b border-gray-200 px-2 pt-4"
                      style={{ minWidth: `${Math.max(trendSeries.length * 36, 640)}px` }}
                    >
                      {trendSeries.map(({ period, value }, index) => {
                        const barHeight = value > 0 ? Math.max((value / maxTrendValue) * 100, 2) : 0;
                        const showLabel = selectedRange?.interval !== 'daily' ||
                          trendSeries.length <= 60 ||
                          index % 14 === 0 ||
                          index === trendSeries.length - 1;
                        return (
                          <div
                            key={period}
                            title={`${period}: ${value.toLocaleString()}`}
                            aria-label={`${period}: ${value.toLocaleString()} ${trendLabel}`}
                            className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-1"
                          >
                            <span className="text-[10px] text-gray-500">
                              {value > 0 ? value.toLocaleString() : ''}
                            </span>
                            <div
                              className="w-full rounded-t bg-sapphire-500"
                              style={{ height: `${barHeight}%` }}
                            />
                            <span className="min-h-4 text-[9px] text-gray-500">
                              {showLabel ? period : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          ) : (
            <div className="mt-6 py-10 text-center text-gray-600">
              Dashboard data is unavailable.
              <button
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
                className="btn-outline ml-3"
              >
                Retry
              </button>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
              <BarChart3 size={20} />
              Quick actions
            </h3>
            <div className="space-y-2">
              <Link to="/admin/listings" className="block px-4 py-3 rounded-xl border border-gray-200 hover:bg-sapphire-50 hover:text-sapphire-600 text-sm font-medium text-gray-700 transition-colors">Manage listings</Link>
              <Link to="/admin/bookings" className="block px-4 py-3 rounded-xl border border-gray-200 hover:bg-sapphire-50 hover:text-sapphire-600 text-sm font-medium text-gray-700 transition-colors">View all bookings</Link>
              <Link to="/admin/payments" className="block px-4 py-3 rounded-xl border border-gray-200 hover:bg-sapphire-50 hover:text-sapphire-600 text-sm font-medium text-gray-700 transition-colors">View payment history</Link>
              <Link to="/admin/reviews" className="block px-4 py-3 rounded-xl border border-gray-200 hover:bg-sapphire-50 hover:text-sapphire-600 text-sm font-medium text-gray-700 transition-colors">Manage reviews</Link>
              <Link to="/admin/users" className="block px-4 py-3 rounded-xl border border-gray-200 hover:bg-sapphire-50 hover:text-sapphire-600 text-sm font-medium text-gray-700 transition-colors">Manage users</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
