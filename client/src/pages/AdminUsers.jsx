import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { AdminPagination } from '../components/AdminPagination';

const initialFilters = {
  role: 'all',
  status: 'all',
  hostStatus: 'all',
  verification: 'all',
};

const accountStatus = (user) => {
  if (user.isSuspended) return 'Suspended';
  if (user.isActive === false) return 'Inactive';
  return 'Active';
};

export const AdminUsers = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(initialFilters);
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [reloadCount, setReloadCount] = useState(0);
  const [pendingUserId, setPendingUserId] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const params = { page, limit: 25, sort, order };
      if (search) params.search = search;
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== 'all') params[key] = value;
      });

      try {
        const response = await api.get('/admin/users', { params });
        if (!active) return;
        setUsers(response.data || []);
        setTotalPages(Number(response.headers['x-total-pages']) || 0);
      } catch (requestError) {
        if (!active) return;
        const message = requestError.response?.data?.message || 'Unable to load users. Please retry.';
        setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };
    if (user) load();
    return () => { active = false; };
  }, [user, page, search, filters, sort, order, reloadCount]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const setSuspended = async (targetUser) => {
    const shouldSuspend = !targetUser.isSuspended;
    setPendingUserId(targetUser._id);
    try {
      await api.put(`/admin/users/${targetUser._id}/suspend`, {
        action: shouldSuspend ? 'suspend' : 'reactivate',
      });
      setUsers((current) => current.map((listedUser) => (
        listedUser._id === targetUser._id
          ? { ...listedUser, isSuspended: shouldSuspend }
          : listedUser
      )));
      toast.success(`User ${shouldSuspend ? 'suspended' : 'reactivated'} successfully`);
    } catch (requestError) {
      toast.error(
        requestError.response?.data?.message ||
        `Unable to ${shouldSuspend ? 'suspend' : 'reactivate'} this user`
      );
    } finally {
      setPendingUserId('');
    }
  };

  const currentUserId = user?._id || user?.id;

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Manage users and hosts</h1>

        <form
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <label className="text-sm font-medium text-gray-700">
            Search name or email
            <div className="flex gap-2 mt-1">
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="input-field min-w-0 flex-1"
                placeholder="Name or email"
              />
              <button type="submit" className="btn-primary">Search</button>
            </div>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Role
            <select
              value={filters.role}
              onChange={(event) => updateFilter('role', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">All roles</option>
              <option value="guest">Guest</option>
              <option value="host">Host role</option>
              <option value="admin">Admin</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Account status
            <select
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Host privileges
            <select
              value={filters.hostStatus}
              onChange={(event) => updateFilter('hostStatus', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">All users</option>
              <option value="host">Hosts (role or privilege)</option>
              <option value="non_host">Non-hosts</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Verification
            <select
              value={filters.verification}
              onChange={(event) => updateFilter('verification', event.target.value)}
              className="input-field mt-1 w-full"
            >
              <option value="all">Any verification status</option>
              <option value="verified">Verified</option>
              <option value="unverified">Not verified</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort by
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(1);
              }}
              className="input-field mt-1 w-full"
            >
              <option value="createdAt">Most recently joined</option>
              <option value="name">Name</option>
              <option value="email">Email</option>
              <option value="role">Role</option>
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort direction
            <select
              value={order}
              onChange={(event) => {
                setOrder(event.target.value);
                setPage(1);
              }}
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
            <div className="p-12 text-center text-gray-500">Loading users...</div>
          ) : (
            <>
              <table className="w-full text-left">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Name</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Email</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Role</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Account</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Host privileges</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Verification</th>
                    <th className="px-5 py-4 text-sm font-semibold text-gray-600">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="px-6 py-12 text-center text-gray-500">
                        No users match these search and filter criteria.
                      </td>
                    </tr>
                  ) : users.map((listedUser) => {
                    const hasHostPrivileges = Boolean(
                      listedUser.isHost || listedUser.role === 'host'
                    );
                    const isSelf = listedUser._id === currentUserId;
                    const isPrivilegedAdmin = listedUser.role === 'admin';
                    const protectedAccount = isSelf || isPrivilegedAdmin;
                    const status = accountStatus(listedUser);

                    return (
                      <tr key={listedUser._id} className="hover:bg-gray-50">
                        <td className="px-5 py-4 font-medium text-sm text-gray-900">
                          {listedUser.name || 'Unnamed user'}
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700">{listedUser.email}</td>
                        <td className="px-5 py-4 text-sm text-gray-700">{listedUser.role}</td>
                        <td className="px-5 py-4">
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            status === 'Suspended'
                              ? 'bg-red-100 text-red-700'
                              : status === 'Inactive'
                                ? 'bg-gray-100 text-gray-600'
                                : 'bg-green-100 text-green-700'
                          }`}>
                            {status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700">
                          {hasHostPrivileges ? 'Host' : 'Non-host'}
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-700">
                          {listedUser.isVerified ? 'Verified' : 'Not verified'}
                        </td>
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            disabled={protectedAccount || pendingUserId === listedUser._id}
                            onClick={() => setSuspended(listedUser)}
                            className="px-3 py-1.5 rounded text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                            title={isSelf ? 'You cannot suspend your own account' : undefined}
                          >
                            {protectedAccount
                              ? (isSelf ? 'Your account' : 'Protected admin')
                              : pendingUserId === listedUser._id
                                ? 'Saving…'
                                : listedUser.isSuspended
                                  ? 'Reactivate'
                                  : 'Suspend'}
                          </button>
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
