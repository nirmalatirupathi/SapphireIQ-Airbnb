import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Star, Clock, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';

export const HostReservations = () => {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/host/reservations');
        setBookings(res.data || []);
      } catch (e) { toast.error('Failed to load reservations'); } finally { setLoading(false); }
    };
    if (user) load();
  }, [user]);

  const respond = async (id, action) => {
    try {
      const res = await api.put(`/host/reservations/${id}`, { action });
      toast.success(`Reservation ${action}ed`);
      setBookings(bookings.map((b) => b._id === id ? res.data.booking : b));
    } catch (err) { toast.error('Failed to respond'); }
  };

  const statusColor = (s) => ({ pending: 'bg-yellow-100 text-yellow-700', confirmed: 'bg-green-100 text-green-700', cancelled: 'bg-red-100 text-red-700', completed: 'bg-gray-100 text-gray-700', rejected: 'bg-gray-100 text-gray-700' }[s] || 'bg-gray-100 text-gray-700');

  if (loading) return <div className="min-h-screen pt-20 flex items-center justify-center"><div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" /></div>;

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Reservations</h1>
        {bookings.length === 0 ? (
          <div className="text-center py-20"><p className="text-gray-600">No reservations yet.</p></div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr><th className="px-6 py-4 text-sm font-semibold text-gray-600">Property</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Guest</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Dates</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Total</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Status</th><th className="px-6 py-4 text-sm font-semibold text-gray-600">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bookings.map((b) => {
                  const l = b.listing || {};
                  return (
                    <tr key={b._id} className="hover:bg-gray-50">
                      <td className="px-6 py-4"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-lg bg-gray-200 flex items-center justify-center">{l.title?.charAt(0)?.toUpperCase() || 'P'}</div><div><p className="font-medium text-gray-900 text-sm">{l.title || 'Property'}</p><p className="text-xs text-gray-500">{l.city || ''}</p></div></div></td>
                      <td className="px-6 py-4"><p className="font-medium text-gray-900 text-sm">{b.guest?.name || 'Guest'}</p><p className="text-xs text-gray-500">{b.guest?.email || ''}</p></td>
                      <td className="px-6 py-4"><p className="text-sm text-gray-900">{new Date(b.checkIn).toLocaleDateString()}</p><p className="text-xs text-gray-500">to {new Date(b.checkOut).toLocaleDateString()}</p></td>
                      <td className="px-6 py-4"><p className="font-medium text-gray-900"><CurrencyAmount amount={b.totalPrice} sourceCurrency={b.currency || 'USD'} showOriginal /></p></td>
                      <td className="px-6 py-4"><span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor(b.status)}`}>{b.status}</span></td>
                      <td className="px-6 py-4">
                        {b.status === 'pending' && (
                          <div className="flex gap-2">
                            <button onClick={() => respond(b._id, 'accept')} className="px-3 py-1.5 bg-green-50 text-green-600 text-xs font-medium rounded hover:bg-green-100 transition-colors">Accept</button>
                            <button onClick={() => respond(b._id, 'reject')} className="px-3 py-1.5 bg-red-50 text-red-600 text-xs font-medium rounded hover:bg-red-100 transition-colors">Reject</button>
                          </div>
                        )}
                        {!b.status === 'pending' && <span className="text-xs text-gray-400">{b.hostResponse || ''}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};