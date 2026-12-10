import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Phone, MapPin, Lock, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';

export const Profile = () => {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: user?.name || '', email: user?.email || '', phone: user?.phone || '',
    address: user?.address || '', city: user?.city || '', country: user?.country || '', bio: user?.bio || '',
  });
  const [loading, setLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar || '');
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [hostActivating, setHostActivating] = useState(false);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(user?.avatar || '');
      return undefined;
    }
    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile, user?.avatar]);

  useEffect(() => {
    if (user) setForm({
      name: user.name || '', email: user.email || '', phone: user.phone || '',
      address: user.address || '', city: user.city || '', country: user.country || '', bio: user.bio || '',
    });
  }, [user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.put('/auth/profile', form);
      updateUser(res.data);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async () => {
    if (!avatarFile) {
      toast.error('Choose an image first');
      return;
    }
    setAvatarLoading(true);
    try {
      const formData = new FormData();
      formData.append('image', avatarFile);
      const res = await api.put('/auth/profile/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      updateUser(res.data);
      setAvatarFile(null);
      toast.success('Profile photo updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Profile photo upload failed');
    } finally {
      setAvatarLoading(false);
    }
  };

  const handleBecomeHost = async () => {
    setHostActivating(true);
    try {
      const response = await api.post('/auth/host');
      updateUser({ role: response.data.role, isHost: response.data.isHost });
      toast.success(response.data.message || 'Host account activated');
      navigate('/host');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to activate host account');
    } finally {
      setHostActivating(false);
    }
  };

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Link to="/" className="text-gray-600 hover:text-sapphire-600 flex items-center gap-2 text-sm font-medium">
          <ArrowRight size={16} /> Back to home
        </Link>
      </nav>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 mb-8">
          <div className="flex flex-col md:flex-row items-center gap-6 mb-8">
            <div className="w-20 h-20 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600 font-bold text-2xl overflow-hidden">
              {avatarPreview
                ? <img src={avatarPreview} alt="Profile" className="w-full h-full object-cover" />
                : user?.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div>
              <h2 className="text-2xl font-bold text-gray-900">{user?.name || 'User'}</h2>
              <p className="text-gray-600">{user?.email}</p>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${user?.role === 'host' ? 'bg-sapphire-100 text-sapphire-700' : 'bg-gray-100 text-gray-600'}`}>
                {user?.role?.toUpperCase()}
              </span>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setAvatarFile(event.target.files?.[0] || null)}
                  aria-label="Choose profile photo"
                  className="text-sm"
                />
                <button
                  type="button"
                  onClick={handleAvatarUpload}
                  disabled={avatarLoading || !avatarFile}
                  className="btn-outline text-sm"
                >
                  {avatarLoading ? 'Uploading...' : 'Upload photo'}
                </button>
              </div>
              {user?.role === 'guest' && (
                <button
                  type="button"
                  onClick={handleBecomeHost}
                  disabled={hostActivating}
                  className="btn-primary mt-4 text-sm"
                >
                  {hostActivating ? 'Activating host account...' : 'Become a host'}
                </button>
              )}
            </div>
          </div>
          <button onClick={logout} className="text-red-600 hover:text-red-700 text-sm font-medium flex items-center gap-1">
            Sign out
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <h3 className="font-bold text-gray-900 mb-6 text-lg">Account Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Full name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input className="input-field pl-10" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input className="input-field pl-10" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Phone</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input className="input-field pl-10" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Address</label>
              <input className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-gray-700">City</label>
              <input className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-gray-700">Country</label>
              <input className="input-field" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium text-gray-700">Bio</label>
              <textarea className="input-field" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn-primary mt-6 w-auto">
            {loading ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
};