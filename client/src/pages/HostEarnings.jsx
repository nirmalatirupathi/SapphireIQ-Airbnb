import { useState, useEffect } from 'react';
import { CreditCard, Calendar, Users, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';

export const HostEarnings = () => {
  const { user } = useAuth();
  const [data, setData] = useState({ totalEarnings: 0, earningsByCurrency: [], bookingsCount: 0, bookings: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/host/earnings');
        setData(res.data || { totalEarnings: 0, earningsByCurrency: [], bookingsCount: 0, bookings: [] });
      } catch (e) { toast.error('Failed to load earnings'); } finally { setLoading(false); }
    };
    if (user) load();
  }, [user]);

  if (loading) return <div className="min-h-screen pt-20 flex items-center justify-center"><div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" /></div>;

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Earnings</h1>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 uppercase font-semibold">Gross paid booking value</p>
                <p className="text-2xl font-bold text-gray-900">
                  {data.earningsByCurrency?.length
                    ? data.earningsByCurrency.map(({ currency, total }) => (
                      <span key={currency} className="mr-3 inline-block">
                        <CurrencyAmount amount={total} sourceCurrency={currency} showOriginal />
                      </span>
                    ))
                    : <CurrencyAmount amount={data.totalEarnings} sourceCurrency="USD" />}
                </p>
                <p className="mt-1 text-xs text-gray-500">Payouts and net host earnings are not separately tracked.</p>
              </div>
              <div className="w-12 h-12 bg-sapphire-100 rounded-xl flex items-center justify-center text-sapphire-600"><CreditCard size={24} /></div>
            </div>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500 uppercase font-semibold">Total bookings</p><p className="text-2xl font-bold text-gray-900">{data.bookingsCount}</p></div>
              <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center text-gray-600"><Calendar size={24} /></div>
            </div>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 uppercase font-semibold">Average gross paid booking</p>
                <p className="text-sm font-bold text-gray-900">
                  {data.earningsByCurrency?.length
                    ? data.earningsByCurrency.map(({ currency, total, count }) => (
                      <span key={currency} className="mr-3 inline-block">
                        <CurrencyAmount amount={count ? total / count : 0} sourceCurrency={currency} showOriginal />
                      </span>
                    ))
                    : <CurrencyAmount amount={data.bookingsCount ? data.totalEarnings / data.bookingsCount : 0} sourceCurrency="USD" />}
                </p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center text-green-600"><TrendingUp size={24} /></div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100"><h3 className="font-bold text-gray-900">Recent bookings</h3></div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr><th className="px-6 py-4 text-sm font-semibold text-gray-600">Property</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Guest</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Date</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Amount</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.bookings || []).map((b) => {
                  const l = b.listing || {};
                  return (
                    <tr key={b._id} className="hover:bg-gray-50">
                      <td className="px-6 py-4"><p className="font-medium text-gray-900 text-sm">{l.title || 'Property'}</p></td>
                      <td className="px-6 py-4"><p className="font-medium text-gray-900 text-sm">{b.guest?.name || 'Guest'}</p></td>
                      <td className="px-6 py-4"><p className="text-sm text-gray-900">{new Date(b.checkIn).toLocaleDateString()}</p></td>
                      <td className="px-6 py-4"><p className="font-medium text-gray-900"><CurrencyAmount amount={b.totalPrice} sourceCurrency={b.currency || 'USD'} /></p></td>
                      <td className="px-6 py-4"><span className={`px-2 py-1 rounded-full text-xs font-medium ${b.paymentStatus === 'paid' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{b.paymentStatus}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};