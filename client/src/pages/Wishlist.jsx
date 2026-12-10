import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';

export const Wishlist = () => {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/users/wishlist');
        setItems(res.data || []);
      } catch (e) { setItems([]); } finally { setLoading(false); }
    };
    if (user) load();
  }, [user]);

  const remove = async (id) => {
    try {
      await api.post(`/users/wishlist/${id}`);
      setItems(items.filter((i) => i.listing?._id !== id || i._id !== id));
      toast.success('Removed from wishlist');
    } catch (e) { toast.error('Failed'); }
  };

  if (loading) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Wishlist</h1>
        {items.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
              <Heart size={32} />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Your wishlist is empty</h3>
            <p className="text-gray-600 mb-6">Save properties you love to come back to them later.</p>
            <Link to="/explore" className="btn-primary">Explore stays</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item) => {
              const l = item.listing || item;
              return (
                <div key={l._id || item._id} className="card relative group">
                  <div className="relative h-64 overflow-hidden">
                    <img src={l.coverImage || l.images?.[0]?.url || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80'} alt={l.title} className="w-full h-full object-cover" />
                    <button onClick={() => remove(l._id)} className="absolute top-3 right-3 w-10 h-10 rounded-full bg-red-500 text-white flex items-center justify-center shadow-lg hover:bg-red-600 transition-colors">
                      <Heart size={18} fill="white" />
                    </button>
                  </div>
                  <div className="p-4">
                    <Link to={`/listing/${l._id}`} className="block">
                      <h3 className="font-bold text-lg text-gray-900 mb-1">{l.title}</h3>
                      <div className="flex items-center gap-1 text-gray-500 text-sm mb-2">
                        <MapPin size={14} className="text-sapphire-500" />
                        <span>{l.city}, {l.country}</span>
                      </div>
                      <div className="flex items-center justify-between mb-3">
                        <CurrencyAmount amount={l.pricePerNight} sourceCurrency={l.currency || 'USD'} showOriginal className="font-bold text-sapphire-600" />
                        <div className="flex items-center gap-1">
                          <Star size={14} className="text-amber-400" />
                          <span className="text-xs text-gray-700 font-medium">{l.averageRating?.toFixed(1) || '0.0'}</span>
                        </div>
                      </div>
                    </Link>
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