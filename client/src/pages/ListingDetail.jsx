import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Star, MapPin, Calendar, Users, Heart, ChevronLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { GoogleMap } from '../components/GoogleMap';
import { CurrencyAmount } from '../components/CurrencyAmount';
import { recordRecentlyViewed } from '../lib/recentlyViewed';

export const ListingDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [listing, setListing] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inWishlist, setInWishlist] = useState(false);
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const [lRes, rRes] = await Promise.all([
          api.get(`/listings/${id}`),
          api.get(`/reviews/listing/${id}`),
        ]);
        setListing(lRes.data.listing);
        setReviews(rRes.data || []);
        if (user) {
          const chk = await api.get(`/users/wishlist/check/${id}`);
          setInWishlist(chk.data.inWishlist);
        }
      } catch (e) {
        toast.error('Failed to load listing');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, user]);

  useEffect(() => {
    if (listing) recordRecentlyViewed(listing, window.localStorage);
  }, [listing]);

  const images = listing?.images || [];
  const rating = listing?.averageRating || 0;
  const mapCenter = listing?.location?.coordinates
    ? { lat: listing.location.coordinates[1], lng: listing.location.coordinates[0] }
    : null;

  const handleWishlist = async () => {
    if (!user) { toast.error('Please sign in'); return; }
    try {
      await api.post(`/users/wishlist/${id}`);
      setInWishlist(!inWishlist);
      toast.success(inWishlist ? 'Removed from wishlist' : 'Added to wishlist');
    } catch (e) { toast.error('Failed'); }
  };

  if (loading) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );
  if (!listing) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="text-center"><p className="text-gray-600">Listing not found</p><Link to="/" className="btn-outline mt-4">Back home</Link></div>
    </div>
  );
  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <nav className="max-w-7xl mx-auto px-4 py-4 flex items-center gap-2">
        <button onClick={() => navigate(-1)} className="text-gray-600 hover:text-sapphire-600 flex items-center gap-1">
          <ChevronLeft size={16} /> Back
        </button>
        <span className="text-xs text-gray-400">/{listing.city}</span>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8">
            <div className="relative h-96 rounded-2xl overflow-hidden shadow-xl mb-4">
              <div className="relative w-full h-full">
                {images.map((img, i) => (
                  <div
                    key={i}
                    className={`absolute inset-0 transition-opacity duration-300 ${activeImage === i ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}
                  >
                    <img src={img.url} alt={listing.title} className="w-full h-full object-cover" />
                  </div>
                ))}
                {images.length === 0 && (
                  <div className="absolute inset-0 bg-gray-100 flex items-center justify-center text-gray-400">
                    <div className="w-8 h-8" />
                  </div>
                )}
              </div>
              {mapCenter && (
                <div className="mt-4">
                  <GoogleMap containerStyle={{ height: '300px', borderRadius: '1rem' }} center={mapCenter} />
                </div>
              )}
              <div className="absolute bottom-4 left-4 z-30 flex gap-2">
                {images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImage(i)}
                    className={`w-10 h-10 rounded-full overflow-hidden border-2 ${activeImage === i ? 'border-white' : 'border-transparent bg-white/60'}`}
                  >
                    <img src={img.url} className="w-full h-full object-cover" alt="" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <span className="px-3 py-1 rounded-full bg-sapphire-100 text-sapphire-700 text-xs font-semibold uppercase tracking-wider">
                  {listing.propertyType}
                </span>
                <h1 className="text-3xl font-bold text-gray-900 mt-2">{listing.title}</h1>
                <p className="text-gray-600 mt-2 line-clamp-2">{listing.description}</p>
                <div className="mt-3 flex items-center gap-2 text-sm text-gray-600" aria-label={`${rating.toFixed(1)} out of 5 from ${listing.reviewCount || reviews.length} reviews`}>
                  <Star size={16} className="text-amber-400" />
                  <span className="font-semibold text-gray-900">{rating.toFixed(1)}</span>
                  <span>({listing.reviewCount || reviews.length} reviews)</span>
                </div>
              </div>
              <button onClick={handleWishlist} className="w-12 h-12 rounded-full bg-white shadow flex items-center justify-center text-gray-600 hover:text-red-500 hover:bg-red-50 transition-colors">
                <Heart size={22} fill={inWishlist ? 'red' : 'none'} />
              </button>
            </div>

            <div className="flex flex-wrap gap-4 text-gray-600 text-sm mb-6">
              <div className="flex items-center gap-2">
                <MapPin size={16} />
                <span>{listing.address}, {listing.city}, {listing.country}</span>
              </div>
              <div className="flex items-center gap-2 border-l border-gray-200 pl-4">
                <Calendar size={16} />
                <span>Check-in {listing.checkInTime} • Check-out {listing.checkOutTime}</span>
              </div>
              <div className="flex items-center gap-2 border-l border-gray-200 pl-4">
                <Users size={16} />
                <span>{listing.capacity} guests</span>
              </div>
            </div>
            {reviews.length > 0 && (
              <div className="mb-6">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <Star size={18} className="text-amber-400" /> Guest Reviews ({reviews.length})
                </h3>
                <div className="space-y-4">
                  {reviews.map((r) => (
                    <div key={r._id} className="p-4 bg-gray-50 rounded-xl">
                      <div className="flex justify-between mb-2">
                        <span className="font-medium text-gray-900 text-sm">{r.guest?.name || 'Guest'}</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <span key={star} className={`text-xs ${star <= r.rating ? 'text-amber-400' : 'text-gray-300'}`}>&starf;</span>
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-gray-700">{r.comment}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4">
            <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100 sticky top-24">
              <div className="flex justify-between items-baseline mb-2">
                <CurrencyAmount
                  amount={listing.pricePerNight}
                  sourceCurrency={listing.currency || 'USD'}
                  showOriginal
                  className="text-2xl font-bold text-gray-900"
                />
                <span className="text-gray-500 text-sm">/night</span>
              </div>
              <p className="text-sm text-gray-500 mb-6">Cleaning and service fees are shown at checkout. Taxes are not currently calculated.</p>

              {user ? (
                <>
                  <button
                    onClick={() => navigate(`/checkout/${listing._id}`)}
                    className="btn-primary w-full mb-4"
                  >
                    Book now
                  </button>
                  <Link to="/wishlist" className="block text-center text-sm font-medium text-sapphire-600 hover:underline">
                    Save to wishlist
                  </Link>
                </>
              ) : (
                <>
                  <button onClick={() => toast.error('Please sign in to book')} className="btn-primary w-full mb-4 opacity-70 cursor-not-allowed">
                    Sign in to book
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
