import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { AdminPagination } from '../components/AdminPagination';

const reviewStatuses = ['pending', 'approved', 'rejected', 'reported', 'all'];

export const AdminReviews = () => {
  const { user } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [status, setStatus] = useState('pending');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [pendingReviewId, setPendingReviewId] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const params = { page, limit: 25, sort, order, status };
      if (search) params.search = search;

      try {
        const response = await api.get('/admin/reviews', { params });
        if (!active) return;
        setReviews(response.data || []);
        setTotalPages(Number(response.headers['x-total-pages']) || 0);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message ||
          'Unable to load reviews. Please retry.';
        setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };
    if (user) load();
    return () => { active = false; };
  }, [user, page, status, search, sort, order, reloadCount]);

  const setFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const moderateReview = async (review, action) => {
    const actionLabel = action === 'unreport' ? 'clear the report from' : action;
    if (!window.confirm(`Are you sure you want to ${actionLabel} this review?`)) return;
    setPendingReviewId(review._id);
    try {
      const response = await api.put(`/admin/reviews/${review._id}`, { action });
      toast.success(response.data?.message || `Review ${action}d`);
      setReloadCount((count) => count + 1);
    } catch (requestError) {
      toast.error(
        requestError.response?.data?.message ||
        `Unable to ${action} this review`
      );
    } finally {
      setPendingReviewId('');
    }
  };

  const currentUserId = user?._id || user?.id;

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Review moderation</h1>
        <p className="text-gray-600 mb-8">
          Approval and rejection update public listing ratings. Report status is managed separately.
        </p>

        <form
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setFilter(setSearch, searchInput.trim());
          }}
        >
          <label className="text-sm font-medium text-gray-700 lg:col-span-2">
            Search review, listing, or guest
            <div className="flex gap-2 mt-1">
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="input-field min-w-0 flex-1"
                placeholder="Comment, review ID, listing, guest name, or email"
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
              {reviewStatuses.map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All reviews' : value[0].toUpperCase() + value.slice(1)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort by
            <select
              value={sort}
              onChange={(event) => setFilter(setSort, event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="createdAt">Created date</option>
              <option value="updatedAt">Last updated</option>
              <option value="rating">Rating</option>
              <option value="isApproved">Approval state</option>
              <option value="isReported">Report state</option>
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

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-x-auto">
          {error ? (
            <div role="alert" className="p-8 text-center">
              <p className="text-red-700 mb-4">{error}</p>
              <button
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
                className="btn-outline"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="p-12 text-center text-gray-500">Loading reviews...</div>
          ) : reviews.length === 0 ? (
            <div className="p-12 text-center text-gray-600">
              No reviews match these filters.
            </div>
          ) : (
            <>
              <table className="w-full text-left min-w-[900px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Listing</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Guest</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Rating</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Comment</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Status</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {reviews.map((review) => {
                    const listing = review.listing || {};
                    const guest = review.guest || {};
                    const isOwnReview =
                      (guest._id || guest).toString() === currentUserId?.toString();
                    const isBusy = pendingReviewId === review._id;
                    const moderationStatus = review.moderationStatus ||
                      (review.isApproved ? 'approved' : 'pending');

                    return (
                      <tr key={review._id} className="hover:bg-gray-50">
                        <td className="px-5 py-4">
                          <p className="font-medium text-sm text-gray-900">
                            {listing.title || 'Unknown listing'}
                          </p>
                          <p className="text-xs text-gray-500">{listing.city || ''}</p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-sm text-gray-900">
                            {guest.name || 'Guest'}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-1" aria-label={`${review.rating} out of 5`}>
                            {Array.from({ length: 5 }, (_, index) => (
                              <span
                                key={index}
                                className={index < review.rating ? 'text-amber-400' : 'text-gray-300'}
                                aria-hidden="true"
                              >
                                ★
                              </span>
                            ))}
                            <span className="text-xs text-gray-500 ml-1">{review.rating}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 max-w-md">
                          <p className="text-sm text-gray-600 line-clamp-3">{review.comment}</p>
                        </td>
                        <td className="px-5 py-4">
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            moderationStatus === 'approved'
                              ? 'bg-green-100 text-green-700'
                              : moderationStatus === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : moderationStatus === 'reported'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-gray-100 text-gray-700'
                          }`}>
                            {moderationStatus}
                          </span>
                          {review.isReported && moderationStatus !== 'reported' && (
                            <p className="text-xs text-amber-700 mt-1">Reported</p>
                          )}
                          {isOwnReview && (
                            <p className="text-xs text-gray-500 mt-1">Your review</p>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-2">
                            {!review.isApproved && (
                              <button
                                type="button"
                                disabled={isBusy || isOwnReview}
                                onClick={() => moderateReview(review, 'approve')}
                                className="px-3 py-1.5 bg-green-50 text-green-700 text-xs font-medium rounded disabled:cursor-not-allowed disabled:opacity-50"
                                title={isOwnReview ? 'Admins cannot moderate their own reviews' : undefined}
                              >
                                {isBusy ? 'Saving…' : 'Approve'}
                              </button>
                            )}
                            {review.isApproved && (
                              <button
                                type="button"
                                disabled={isBusy || isOwnReview}
                                onClick={() => moderateReview(review, 'reject')}
                                className="px-3 py-1.5 bg-red-50 text-red-700 text-xs font-medium rounded disabled:cursor-not-allowed disabled:opacity-50"
                                title={isOwnReview ? 'Admins cannot moderate their own reviews' : undefined}
                              >
                                {isBusy ? 'Saving…' : 'Reject'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => moderateReview(
                                review,
                                review.isReported ? 'unreport' : 'report'
                              )}
                              className="px-3 py-1.5 bg-amber-50 text-amber-800 text-xs font-medium rounded disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isBusy ? 'Saving…' : review.isReported ? 'Unreport' : 'Report'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <AdminPagination page={page} totalPages={totalPages} onPageChange={setPage} />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
