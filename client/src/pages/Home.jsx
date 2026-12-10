import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Star, MapPin, Users, ArrowRight } from 'lucide-react';
import { ListingSkeleton } from '../components/Skeleton';
import { PropertyCard } from '../components/PropertyCard';
import api from '../lib/api';
import { RecentlyViewed } from '../components/RecentlyViewed';
import { readRecentlyViewed } from '../lib/recentlyViewed';

export const Home = () => {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [recentListings, setRecentListings] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    setRecentListings(readRecentlyViewed(window.localStorage));
  }, []);

  useEffect(() => {
    const fetchListings = async () => {
      try {
        const res = await api.get('/listings', { params: { limit: 6, sort: '-averageRating' } });
        setListings(res.data.listings || []);
      } catch (e) {
        setListings([]);
      } finally {
        setLoading(false);
      }
    };
    fetchListings();
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!search) return;
    navigate(`/explore?city=${encodeURIComponent(search.trim())}`);
  };

  return (
    <div className="min-h-screen">
      <section className="relative h-[70vh] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1920&q=80"
            alt="Hero"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-sapphire-900/80 via-sapphire-900/40 to-transparent" />
        </div>
        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-white">
          <div className="max-w-2xl">
            <h1 className="text-4xl md:text-6xl font-extrabold text-balance mb-6 leading-tight">
              Find your perfect stay
            </h1>
            <p className="text-lg text-sapphire-100 mb-8">
              Premium accommodations around the world. Discover unique homes, villas, and getaways.
            </p>
            <form onSubmit={handleSearch} className="bg-white/10 backdrop-blur-md p-1 rounded-2xl border border-white/20 shadow-xl flex flex-col md:flex-row gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/90">
                  <MapPin className="text-sapphire-600 w-5 h-5" />
                  <input
                    className="flex-1 bg-transparent outline-none text-gray-900 placeholder:text-gray-400"
                    placeholder="Where are you going?"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
              <button
                type="submit"
                className="bg-sapphire-600 hover:bg-sapphire-700 text-white px-8 py-3 rounded-xl font-semibold transition-colors flex items-center gap-2 whitespace-nowrap"
              >
                Search <ArrowRight size={18} />
              </button>
            </form>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-10">
            <h2 className="text-2xl font-bold text-gray-900">Featured Stays</h2>
            <Link to="/explore" className="text-sapphire-600 font-medium hover:underline">
              View all stays
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {loading
              ? [1, 2, 3, 4, 5, 6].map((i) => <ListingSkeleton key={i} />)
              : listings.length > 0
              ? listings.map((l) => <PropertyCard key={l._id} listing={l} />)
              : (
                <div className="col-span-full text-center py-10 text-gray-500">
                  No featured stays available.
                </div>
              )}
          </div>
        </div>
      </section>

      <section className="py-20 bg-sapphire-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-6">Why choose SapphireIQ Stays?</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-4xl mx-auto">
            <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">
              <div className="w-12 h-12 bg-sapphire-100 rounded-lg flex items-center justify-center text-sapphire-600 mb-4">
                <Star size={24} />
              </div>
              <h3 className="font-bold text-gray-900 mb-2">Verified Quality</h3>
              <p className="text-gray-600 text-sm">Every listing is reviewed and verified for your peace of mind.</p>
            </div>
            <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">
              <div className="w-12 h-12 bg-sapphire-100 rounded-lg flex items-center justify-center text-sapphire-600 mb-4">
                <Users size={24} />
              </div>
              <h3 className="font-bold text-gray-900 mb-2">Flexible Stays</h3>
              <p className="text-gray-600 text-sm">Book for one night or several weeks with flexible policies.</p>
            </div>
            <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100">
              <div className="w-12 h-12 bg-sapphire-100 rounded-lg flex items-center justify-center text-sapphire-600 mb-4">
                <MapPin size={24} />
              </div>
              <h3 className="font-bold text-gray-900 mb-2">Global Destinations</h3>
              <p className="text-gray-600 text-sm">Stay in the world's most inspiring cities and retreats.</p>
            </div>
          </div>
        </div>
      </section>
      <RecentlyViewed listings={recentListings} />
    </div>
  );
};