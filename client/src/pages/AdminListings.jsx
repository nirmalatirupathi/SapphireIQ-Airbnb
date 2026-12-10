import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { AdminPagination } from '../components/AdminPagination';
import { CurrencyAmount } from '../components/CurrencyAmount';

const formatListingStatus = (listing) => {
  if (listing.isSuspended) {
    return !listing.isApproved && listing.moderation?.action === 'reject'
      ? 'Rejected'
      : 'Suspended';
  }
  return listing.isApproved ? 'Approved' : 'Pending';
};

const formatAction = (action) => ({
  approve: 'approve',
  reject: 'reject',
  suspend: 'suspend',
  reactivate: 'reactivate',
}[action]);

export const AdminListings = () => {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [status, setStatus] = useState('pending');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [reasons, setReasons] = useState({});
  const [pendingAction, setPendingAction] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError('');
      const params = { status, page, limit: 25, sort, order };
      if (search) params.search = search;

      try {
        const response = await api.get('/admin/listings', { params });
        if (!active) return;
        setListings(response.data || []);
        setTotalPages(Number(response.headers['x-total-pages']) || 0);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message || 'Unable to load listings. Please retry.';
        setLoadError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };
    if (user) load();
    return () => { active = false; };
  }, [user, status, page, search, sort, order, reloadCount]);

  const moderateListing = async (listing, action) => {
    const label = formatAction(action);
    if (!window.confirm(`Are you sure you want to ${label} "${listing.title}"?`)) return;

    setPendingAction(`${listing._id}:${action}`);
    try {
      const reason = reasons[listing._id]?.trim();
      const response = await api.put(`/admin/listings/${listing._id}`, {
        action,
        ...(reason && { reason }),
      });
      toast.success(response.data?.message || `Listing ${label}d`);
      setReloadCount((count) => count + 1);
    } catch (requestError) {
      toast.error(
        requestError.response?.data?.message ||
        `Unable to ${label} this listing`
      );
    } finally {
      setPendingAction('');
    }
  };

  const setFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Manage listings</h1>

        <form
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setFilter(setSearch, searchInput.trim());
          }}
        >
          <label className="text-sm font-medium text-gray-700">
            Search listing or host
            <div className="flex gap-2 mt-1">
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="input-field min-w-0 flex-1"
                placeholder="Title, city, host name or email"
              />
              <button type="submit" className="btn-primary">Search</button>
            </div>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Moderation status
            <select
              value={status}
              onChange={(event) => setFilter(setStatus, event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="suspended">Suspended or rejected</option>
              <option value="all">All listings</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort by
            <select
              value={sort}
              onChange={(event) => setFilter(setSort, event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="createdAt">Creation date</option>
              <option value="title">Title</option>
              <option value="city">City</option>
              <option value="pricePerNight">Price</option>
              <option value="averageRating">Rating</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort direction
            <select
              value={order}
              onChange={(event) => setFilter(setOrder, event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>
        </form>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {loadError ? (
            <div role="alert" className="p-8 text-center">
              <p className="text-red-700 mb-4">{loadError}</p>
              <button
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
                className="btn-outline"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="p-12 text-center text-gray-500">Loading listings...</div>
          ) : listings.length === 0 ? (
            <div className="p-12 text-center text-gray-600">No listings match these filters.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
              {listings.map((listing) => {
                const host = listing.host || {};
                const state = formatListingStatus(listing);
                const actionBusy = pendingAction.startsWith(`${listing._id}:`);
                return (
                  <article key={listing._id} className="border border-gray-200 rounded-xl p-4 bg-white">
                    <div className="flex items-center gap-3 mb-3">
                      {listing.coverImage || listing.images?.[0]?.url ? (
                        <img
                          src={listing.coverImage || listing.images[0].url}
                          alt={listing.title}
                          className="w-16 h-16 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center text-xs text-gray-500">
                          No image
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 text-sm">{listing.title}</p>
                        <p className="text-xs text-gray-500">{listing.city}, {listing.country}</p>
                        <p className="text-xs text-gray-500">
                          Host: {host.name || 'Unknown host'}{host.email ? ` (${host.email})` : ''}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-gray-600 mb-3 line-clamp-2">{listing.description}</p>
                    <div className="flex flex-wrap gap-2 text-xs mb-3">
                      <span className="px-2 py-1 rounded-full bg-sapphire-50 text-sapphire-700">
                        Approval: {listing.isApproved ? 'Approved' : 'Pending'}
                      </span>
                      <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-700">
                        Suspension: {listing.isSuspended ? 'Suspended' : 'Not suspended'}
                      </span>
                      <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-700">
                        Status: {state}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mb-3">
                      Created: {listing.createdAt ? new Date(listing.createdAt).toLocaleString() : 'Unknown'}
                    </p>
                    {listing.moderation && (
                      <div className="text-xs text-gray-600 mb-4">
                        <p>Last moderation: {listing.moderation.action}</p>
                        {listing.moderation.reason && <p>Reason: {listing.moderation.reason}</p>}
                      </div>
                    )}

                    <div className="flex justify-between items-center gap-3">
                      <span className="text-sm font-bold text-sapphire-600">
                        <CurrencyAmount amount={listing.pricePerNight} sourceCurrency={listing.currency || 'USD'} />
                        {' /night'}
                      </span>
                      <div className="flex flex-wrap gap-2 justify-end">
                        {!listing.isApproved && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => moderateListing(listing, 'approve')}
                            className="px-3 py-1.5 bg-green-50 text-green-700 text-xs font-medium rounded disabled:opacity-50"
                          >
                            {pendingAction === `${listing._id}:approve` ? 'Saving...' : 'Approve'}
                          </button>
                        )}
                        {!listing.isApproved && !listing.isSuspended && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => moderateListing(listing, 'reject')}
                            className="px-3 py-1.5 bg-red-50 text-red-700 text-xs font-medium rounded disabled:opacity-50"
                          >
                            {pendingAction === `${listing._id}:reject` ? 'Saving...' : 'Reject'}
                          </button>
                        )}
                        {listing.isApproved && !listing.isSuspended && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => moderateListing(listing, 'suspend')}
                            className="px-3 py-1.5 bg-red-50 text-red-700 text-xs font-medium rounded disabled:opacity-50"
                          >
                            {pendingAction === `${listing._id}:suspend` ? 'Saving...' : 'Suspend'}
                          </button>
                        )}
                        {listing.isApproved && listing.isSuspended && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => moderateListing(listing, 'reactivate')}
                            className="px-3 py-1.5 bg-green-50 text-green-700 text-xs font-medium rounded disabled:opacity-50"
                          >
                            {pendingAction === `${listing._id}:reactivate` ? 'Saving...' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    </div>
                    {!listing.isApproved && listing.isSuspended && (
                      <p className="text-xs text-gray-500 mt-3">
                        This listing is suspended and unapproved. Review it before approving.
                      </p>
                    )}
                    <label className="block text-xs text-gray-600 mt-4">
                      Optional moderation reason
                      <input
                        type="text"
                        maxLength={500}
                        value={reasons[listing._id] || ''}
                        onChange={(event) => setReasons((current) => ({
                          ...current,
                          [listing._id]: event.target.value,
                        }))}
                        className="input-field mt-1"
                      />
                    </label>
                  </article>
                );
              })}
            </div>
          )}
          {!loadError && !loading && listings.length > 0 && (
            <AdminPagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </div>
      </div>
    </div>
  );
};
