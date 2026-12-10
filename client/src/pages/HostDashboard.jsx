import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Home, Plus, Calendar, CreditCard, Users, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';

const listingStatus = (listing) => {
  if (listing.isSuspended && !listing.isApproved) return 'Rejected';
  if (listing.isSuspended) return 'Suspended';
  return listing.isApproved ? 'Approved' : 'Pending approval';
};

export const HostDashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState({ listings: 0, bookings: 0, earnings: 0, earningsByCurrency: [] });
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [lRes, bRes] = await Promise.all([api.get('/listings/host'), api.get('/host/earnings')]);
        setListings(lRes.data || []);
        setStats({
          listings: lRes.data?.length || 0,
          bookings: bRes.data?.bookingsCount || 0,
          earnings: bRes.data?.totalEarnings || 0,
          earningsByCurrency: bRes.data?.earningsByCurrency || [],
        });
      } catch (e) { toast.error('Failed to load dashboard'); } finally { setLoading(false); }
    };
    if (user) load();
  }, [user]);

  if (loading) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Host Dashboard</h1>
            <p className="text-gray-600">Manage your listings and bookings</p>
          </div>
          <Link to="/host/create" className="btn-primary flex items-center gap-2">
            <Plus size={18} /> List a property
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <p className="text-sm text-gray-500 uppercase font-semibold mb-2">Total listings</p>
            <p className="text-2xl font-bold text-gray-900">{stats.listings}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <p className="text-sm text-gray-500 uppercase font-semibold mb-2">Total bookings</p>
            <p className="text-2xl font-bold text-gray-900">{stats.bookings}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <p className="text-sm text-gray-500 uppercase font-semibold mb-2">Gross paid booking value</p>
            <p className="text-2xl font-bold text-gray-900">
              {stats.earningsByCurrency.length
                ? stats.earningsByCurrency.map(({ currency, total }) => (
                  <span key={currency} className="mr-3 inline-block">
                    <CurrencyAmount amount={total} sourceCurrency={currency} showOriginal />
                  </span>
                ))
                : <CurrencyAmount amount={stats.earnings} sourceCurrency="USD" />}
            </p>
            <p className="mt-1 text-xs text-gray-500">Gross booking value, not net host payout.</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-bold text-gray-900">Your listings</h3>
            <div className="flex flex-wrap gap-4">
              <Link to="/host/reservations" className="text-sm text-sapphire-600 hover:underline font-medium">View reservations</Link>
              <Link to="/host/earnings" className="text-sm text-sapphire-600 hover:underline font-medium">View earnings</Link>
            </div>
          </div>
          <div className="p-0">
            {listings.length === 0 ? (
              <div className="p-12 text-center">
                <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400"><Home size={24} /></div>
                <h3 className="text-lg font-bold text-gray-900 mb-2">No listings yet</h3>
                <p className="text-gray-600 mb-4">Create your first listing to start hosting.</p>
                <Link to="/host/create" className="btn-primary">List a property</Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4">
                {listings.map((l) => (
                  <div key={l._id} className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                    <img src={l.coverImage || l.images?.[0]?.url || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=400&q=80'} alt={l.title} className="w-full h-32 object-cover rounded-lg mb-3" />
                    <h4 className="font-bold text-gray-900 text-sm mb-1">{l.title}</h4>
                    <p className="text-xs text-gray-500 mb-3">{l.city}, {l.country}</p>
                    <div className="mb-3">
                      <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                        listingStatus(l) === 'Approved'
                          ? 'bg-green-100 text-green-700'
                          : listingStatus(l) === 'Rejected' || listingStatus(l) === 'Suspended'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}>
                        {listingStatus(l)}
                      </span>
                      {listingStatus(l) === 'Rejected' && l.moderation?.action === 'reject' && l.moderation.reason && (
                        <p className="mt-2 text-xs text-red-700">
                          Review note: {l.moderation.reason}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-between items-center">
                      <CurrencyAmount amount={l.pricePerNight} sourceCurrency={l.currency || 'USD'} className="text-sm font-bold text-sapphire-600" />
                      <Link to={`/host/edit/${l._id}`} className="text-xs text-sapphire-600 hover:underline">Edit</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};