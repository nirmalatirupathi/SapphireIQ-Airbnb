import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Star, Heart } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from './CurrencyAmount';

export const PropertyCard = ({ listing }) => {
  const { user } = useAuth();
  const [inWishlist, setInWishlist] = useState(user?.wishlist?.includes(listing._id) || false);

  const handleWishlist = async (e) => {
    e.stopPropagation();
    if (!user) {
      toast.error('Please sign in to save properties');
      return;
    }
    try {
      await api.post(`/users/wishlist/${listing._id}`);
      setInWishlist(!inWishlist);
      toast.success(inWishlist ? 'Removed from wishlist' : 'Added to wishlist');
    } catch (err) {
      toast.error('Failed to update wishlist');
    }
  };

  const rating = listing.averageRating || 0;

  return (
    <Link to={`/listing/${listing._id}`} className="group block">
      <div className="card">
        <div className="relative h-64 overflow-hidden">
          <img
            src={listing.coverImage || listing.images?.[0]?.url || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80'}
            alt={listing.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          <div className="absolute top-3 left-3 z-10">
            <span className="bg-white/90 backdrop-blur px-2 py-1 rounded-lg text-xs font-semibold text-gray-700 shadow-sm">
              {listing.propertyType}
            </span>
          </div>
          <button onClick={handleWishlist} className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-white/90 backdrop-blur flex items-center justify-center text-gray-600 hover:text-sapphire-600 hover:bg-white transition-colors shadow-sm">
            <Heart size={18} fill={inWishlist ? 'red' : 'none'} />
          </button>
        </div>
        <div className="p-5">
          <div className="flex justify-between items-start mb-2">
            <h3 className="font-bold text-lg text-gray-900 group-hover:text-sapphire-600 transition-colors leading-tight">{listing.title}</h3>
          </div>
          <div className="flex items-center gap-1 text-gray-500 text-sm mb-3">
            <MapPin size={14} className="text-sapphire-500" />
            <span className="line-clamp-1">{listing.city}, {listing.country}</span>
          </div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1">
              <Star size={16} className="text-amber-400" />
              <span className="font-medium text-gray-700">{rating.toFixed(1)}</span>
              <span className="text-xs text-gray-400">({listing.reviewCount || 0})</span>
            </div>
            <CurrencyAmount
              amount={listing.pricePerNight}
              sourceCurrency={listing.currency || 'USD'}
              showOriginal
              className="text-right font-bold text-sapphire-600"
            />
            <span className="text-sm text-gray-500">/night</span>
          </div>
          <div className="flex items-center gap-2 text-gray-500 text-sm">
            <span>{listing.bedrooms} bd</span>
            <span>•</span>
            <span>{listing.bathrooms} ba</span>
            <span>•</span>
            <span>{listing.capacity} guests</span>
          </div>
        </div>
      </div>
    </Link>
  );
};