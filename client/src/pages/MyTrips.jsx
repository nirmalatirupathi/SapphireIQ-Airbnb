import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Star, MapPin, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';

export const MyTrips = () => {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/bookings/mine');
        setBookings(res.data || []);
      } catch (e) { setBookings([]); } finally { setLoading(false); }
    };
    if (user) load();
  }, [user]);

  const cancel = async (id) => {
    if (!window.confirm('Cancel this booking?')) return;
    try {
      await api.put(`/bookings/${id}/cancel`);
      setBookings(bookings.map((b) => b._id === id ? { ...b, status: 'cancelled' } : b));
      toast.success('Booking cancelled');
    } catch (e) { toast.error('Failed to cancel'); }
  };

  const statusColor = (s) => {
    const map = { pending: 'bg-yellow-100 text-yellow-700', confirmed: 'bg-green-100 text-green-700', cancelling: 'bg-amber-100 text-amber-700', cancelled: 'bg-red-100 text-red-700', completed: 'bg-gray-100 text-gray-700', rejected: 'bg-gray-100 text-gray-700' };
    return map[s] || 'bg-gray-100 text-gray-700';
  };

  if (loading) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">My Trips</h1>
        {bookings.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
              <Calendar size={32} />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">No trips yet</h3>
            <p className="text-gray-600 mb-6">Your upcoming and past stays will appear here.</p>
            <Link to="/explore" className="btn-primary">Explore stays</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {bookings.map((b) => {
              const l = b.listing || {};
              return (
                <div key={b._id} className="card bg-white">
                  <div className="h-48 relative overflow-hidden">
                    <img src={l.coverImage || l.images?.[0]?.url || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80'} alt={l.title} className="w-full h-full object-cover" />
                    <span className={`absolute top-3 left-3 px-2 py-1 rounded text-xs font-semibold ${statusColor(b.status)}`}>{b.status}</span>
                  </div>
                  <div className="p-4">
                    <Link to={`/listing/${l._id}`} className="block">
                      <h3 className="font-bold text-gray-900 mb-1">{l.title || 'Property'}</h3>
                      <div className="flex items-center gap-1 text-gray-500 text-sm mb-3">
                        <MapPin size={14} className="text-sapphire-500" />
                        <span className="line-clamp-1">{l.city || ''}, {l.country || ''}</span>
                      </div>
                      <div className="space-y-2 text-sm text-gray-600 mb-4">
                        <div className="flex items-center gap-2"><Calendar size={14} /> <span>{new Date(b.checkIn).toLocaleDateString()}</span> to <span>{new Date(b.checkOut).toLocaleDateString()}</span></div>
                        <div className="flex items-center gap-2"><Clock size={14} /> <span>{b.nights} night(s)</span></div>
                        <div className="flex items-center gap-2"><Star size={14} className="text-amber-400" /> <CurrencyAmount amount={b.totalPrice} sourceCurrency={b.currency || 'USD'} showOriginal /> <span>total</span></div>
                      </div>
                    </Link>
                    {['pending', 'confirmed', 'cancelling'].includes(b.status) ? (
                      <button onClick={() => cancel(b._id)} className="w-full py-2 px-4 border border-red-200 text-red-600 rounded-xl text-sm font-medium hover:bg-red-50 transition-colors">
                        {b.status === 'cancelling' ? 'Retry cancellation' : 'Cancel booking'}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};