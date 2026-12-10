import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { readRecentlyViewed } from '../lib/recentlyViewed';

export const RecentlyViewed = ({ listings }) => {
  if (!listings.length) return null;

  return (
    <section className="py-12 bg-gray-50" aria-labelledby="recently-viewed-heading">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 id="recently-viewed-heading" className="text-xl font-bold text-gray-900 mb-5">
          Recently viewed
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {listings.map((listing) => (
            <Link
              key={listing.id}
              to={`/listing/${encodeURIComponent(listing.id)}`}
              className="group overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm hover:shadow-md transition-shadow"
            >
              <img
                src={listing.image || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=400&q=80'}
                alt=""
                className="h-28 w-full object-cover"
                loading="lazy"
              />
              <span className="block p-3">
                <span className="block truncate text-sm font-semibold text-gray-900 group-hover:text-sapphire-600">
                  {listing.title}
                </span>
                <span className="mt-1 flex items-center gap-1 truncate text-xs text-gray-500">
                  <MapPin size={12} />
                  {[listing.city, listing.country].filter(Boolean).join(', ') || 'View property'}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};
