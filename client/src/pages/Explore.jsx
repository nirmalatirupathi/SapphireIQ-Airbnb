import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { ListingSkeleton } from '../components/Skeleton';
import { PropertyCard } from '../components/PropertyCard';
import api from '../lib/api';
import { AMENITIES, PROPERTY_TYPES } from '../constants/listingOptions';
import {
  fetchExploreListings,
  parseAmenitiesFilter,
  readExploreQuery,
  updateExploreParams,
} from './exploreQuery';
import { SUPPORTED_CURRENCIES } from '../lib/currency';

const EMPTY_FILTERS = {
  city: '',
  propertyType: '',
  minPrice: '',
  maxPrice: '',
  priceCurrency: 'usd',
  guests: '',
  bedrooms: '',
  bathrooms: '',
  amenities: '',
  minRating: '',
  lat: '',
  lng: '',
  radiusKm: '25',
};

export const Explore = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryString = searchParams.toString();
  const query = readExploreQuery(new URLSearchParams(queryString));
  const [draftFilters, setDraftFilters] = useState({
    ...EMPTY_FILTERS,
    ...query.filters,
    radiusKm: query.filters.radiusKm || '25',
  });
  const [listings, setListings] = useState([]);
  const [pagination, setPagination] = useState({
    currentPage: Number(query.page) || 1,
    totalPages: 0,
    total: 0,
    resultCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [coordinateError, setCoordinateError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const activeQuery = readExploreQuery(new URLSearchParams(queryString));
    setDraftFilters({
      ...EMPTY_FILTERS,
      ...activeQuery.filters,
      radiusKm: activeQuery.filters.radiusKm || '25',
    });
  }, [queryString]);

  useEffect(() => {
    const controller = new AbortController();
    const activeQuery = readExploreQuery(new URLSearchParams(queryString));
    setLoading(true);
    setError('');

    fetchExploreListings(api, activeQuery, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setListings(result.listings);
      setPagination(result.pagination);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setListings([]);
      setError('Unable to load stays right now. Please try again.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [queryString, retryCount]);

  const applyQueryUpdate = (changes) => {
    const nextParams = updateExploreParams(searchParams, changes);
    if (nextParams.toString() !== queryString) {
      setSearchParams(nextParams);
    }
  };

  const updateDraftFilter = (field, value) => {
    setDraftFilters((current) => ({ ...current, [field]: value }));
  };

  const showResults = () => {
    if (Boolean(draftFilters.lat) !== Boolean(draftFilters.lng)) {
      setCoordinateError('Enter both latitude and longitude to search by location.');
      return;
    }
    setCoordinateError('');
    applyQueryUpdate({ filters: draftFilters });
    setFilterOpen(false);
  };

  const toggleAmenity = (amenity) => {
    setDraftFilters((current) => {
      const selected = parseAmenitiesFilter(current.amenities);
      const next = selected.includes(amenity)
        ? selected.filter((item) => item !== amenity)
        : [...selected, amenity];
      return { ...current, amenities: next.length ? JSON.stringify(next) : '' };
    });
  };

  const selectedAmenities = parseAmenitiesFilter(draftFilters.amenities);

  return (
    <div className="min-h-screen pt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Explore Stays</h1>
            <p className="text-gray-600">Find your perfect accommodation</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => setFilterOpen(!filterOpen)} className="flex items-center gap-2 btn-ghost">
              <SlidersHorizontal size={18} /> Filters
            </button>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              Sort by
              <select
                aria-label="Sort listings"
                className="input-field min-w-44"
                value={query.sort}
                onChange={(event) => applyQueryUpdate({ sort: event.target.value })}
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="rating_desc">Highest rated</option>
              </select>
            </label>
          </div>
        </div>
        {filterOpen && (
          <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100 mb-8 animate-fade-in">
            <div className="flex justify-between items-start mb-6">
              <h3 className="font-bold text-gray-900">Filters</h3>
              <button onClick={() => setFilterOpen(false)} className="text-gray-400 hover:text-gray-600">&times;</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Destination</label>
                <input className="input-field" placeholder="City" value={draftFilters.city} onChange={(e) => updateDraftFilter('city', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Latitude</label>
                <input type="number" step="any" min="-90" max="90" className="input-field" value={draftFilters.lat} onChange={(e) => { setCoordinateError(''); updateDraftFilter('lat', e.target.value); }} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Longitude</label>
                <input type="number" step="any" min="-180" max="180" className="input-field" value={draftFilters.lng} onChange={(e) => { setCoordinateError(''); updateDraftFilter('lng', e.target.value); }} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Search radius (km)</label>
                <input type="number" step="any" min="0.1" max="500" className="input-field" value={draftFilters.radiusKm} onChange={(e) => updateDraftFilter('radiusKm', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Property type</label>
                <select className="input-field" value={draftFilters.propertyType} onChange={(e) => updateDraftFilter('propertyType', e.target.value)}>
                  <option value="">All types</option>
                  {propertyTypes.map((type) => <option key={type} value={type}>{type.charAt(0).toUpperCase() + type.slice(1)}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Min nightly price</label>
                <input type="number" className="input-field" value={draftFilters.minPrice} onChange={(e) => updateDraftFilter('minPrice', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Max nightly price</label>
                <input type="number" className="input-field" value={draftFilters.maxPrice} onChange={(e) => updateDraftFilter('maxPrice', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Price range currency</label>
                <select
                  className="input-field"
                  value={draftFilters.priceCurrency || 'usd'}
                  onChange={(event) => updateDraftFilter('priceCurrency', event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map(({ code, name }) => (
                    <option key={code} value={code.toLowerCase()}>{code} — {name}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500">A price range filters listings priced in this currency.</p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Guests</label>
                <input type="number" className="input-field" value={draftFilters.guests} onChange={(e) => updateDraftFilter('guests', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Bedrooms</label>
                <input type="number" className="input-field" value={draftFilters.bedrooms} onChange={(e) => updateDraftFilter('bedrooms', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Bathrooms</label>
                <input type="number" className="input-field" value={draftFilters.bathrooms} onChange={(e) => updateDraftFilter('bathrooms', e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Min rating</label>
                <select className="input-field" value={draftFilters.minRating} onChange={(e) => updateDraftFilter('minRating', e.target.value)}>
                  <option value="">Any</option><option value="4">4+ stars</option><option value="3">3+ stars</option>
                </select>
              </div>
              <fieldset className="space-y-2 lg:col-span-2">
                <legend className="text-sm font-medium text-gray-700">Amenities</legend>
                <div className="flex flex-wrap gap-3">
                  {AMENITIES.map((amenity) => (
                    <label key={amenity} className="flex items-center gap-2 text-sm text-gray-600">
                      <input
                        type="checkbox"
                        checked={selectedAmenities.includes(amenity)}
                        onChange={() => toggleAmenity(amenity)}
                      />
                      {amenity}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {coordinateError && (
              <p className="mt-3 text-sm text-red-600" role="alert">{coordinateError}</p>
            )}
            <div className="mt-6 flex gap-3">
              <button onClick={showResults} className="btn-primary flex-1">Show results</button>
              <button onClick={() => setFilterOpen(false)} className="btn-ghost flex-1">Cancel</button>
            </div>
          </div>
        )}
        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700" role="alert">
            <p>{error}</p>
            <button className="mt-2 font-semibold underline" onClick={() => setRetryCount((count) => count + 1)}>
              Retry
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading
            ? [1, 2, 3, 4, 5, 6].map((index) => <ListingSkeleton key={index} />)
            : !error && listings.length > 0
              ? listings.map((listing) => <PropertyCard key={listing._id} listing={listing} />)
              : !error && (
                <div className="col-span-full text-center py-20">
                  <h3 className="text-lg font-bold text-gray-900 mb-2">No stays found</h3>
                  <p className="text-gray-600">Try adjusting your filters.</p>
                </div>
              )}
        </div>
        {!error && (
          <div className="mt-8 mb-12 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-gray-600" aria-live="polite">
              {pagination.resultCount} results on this page · {pagination.total} total
            </p>
            <div className="flex items-center gap-3">
              <button
                className="btn-outline flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={loading || pagination.currentPage <= 1}
                onClick={() => applyQueryUpdate({ page: pagination.currentPage - 1 })}
              >
                <ChevronLeft size={18} /> Previous
              </button>
              <span className="text-sm text-gray-700" aria-live="polite">
                Page {pagination.currentPage} of {pagination.totalPages}
              </span>
              <button
                className="btn-outline flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={loading || pagination.currentPage >= pagination.totalPages}
                onClick={() => applyQueryUpdate({ page: pagination.currentPage + 1 })}
              >
                Next <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
