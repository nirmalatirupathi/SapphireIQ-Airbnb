import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { SUPPORTED_CURRENCIES } from '../lib/currency';

export const EditListing = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form, setForm] = useState({
    title: '', description: '', propertyType: 'apartment', address: '', city: '', state: '', country: '', zipCode: '',
    pricePerNight: '', currency: 'usd', cleaningFee: '', serviceFee: '', capacity: '', bedrooms: '', bathrooms: '',
    amenities: [], cancellationPolicy: 'moderate', checkInTime: '15:00', checkOutTime: '11:00',
  });
  const [images, setImages] = useState([]);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const PROPERTY_TYPES = ['apartment', 'house', 'villa', 'cabin', 'cottage', 'studio', 'bungalow'];

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get(`/listings/${id}`);
        const l = res.data.listing;
        setForm({
          title: l.title, description: l.description, propertyType: l.propertyType, address: l.address,
          city: l.city, state: l.state, country: l.country, zipCode: l.zipCode,
          pricePerNight: l.pricePerNight, currency: (l.currency || 'usd').toLowerCase(), cleaningFee: l.cleaningFee, serviceFee: l.serviceFee,
          capacity: l.capacity, bedrooms: l.bedrooms, bathrooms: l.bathrooms,
          amenities: l.amenities || [], cancellationPolicy: l.cancellationPolicy,
          checkInTime: l.checkInTime, checkOutTime: l.checkOutTime,
        });
        setImages(l.images || []);
        setPreviewUrls((l.images || []).map(i => i.url));
      } catch (e) { toast.error('Failed to load listing'); } finally { setLoading(false); }
    };
    load();
  }, [id]);

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    if (images.length + files.length > 10) {
      toast.error('Max 10 images');
      e.target.value = '';
      return;
    }
    const previews = files.map(f => URL.createObjectURL(f));
    setImages(prev => [...prev, ...files]);
    setPreviewUrls(prev => [...prev, ...previews]);
  };

  const removeImage = (index) => {
    const image = images[index];
    if (image instanceof File) {
      URL.revokeObjectURL(previewUrls[index]);
    }
    setImages((current) => current.filter((_, imageIndex) => imageIndex !== index));
    setPreviewUrls((current) => current.filter((_, imageIndex) => imageIndex !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formData = new FormData();
      images.filter((image) => image instanceof File).forEach((image) => formData.append('images', image));
      formData.append(
        'retainedImageIds',
        JSON.stringify(images.filter((image) => !(image instanceof File)).map((image) => image.publicId).filter(Boolean))
      );
      Object.entries(form).forEach(([k, v]) => {
        if (k === 'amenities') formData.append('amenities', JSON.stringify(v));
        else formData.append(k, v);
      });
      await api.put(`/listings/${id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Listing updated!');
      navigate('/host');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="min-h-screen pt-20 flex items-center justify-center"><div className="animate-pulse h-32 w-64 bg-gray-200 rounded-2xl" /></div>;
  if (!user) return <div className="min-h-screen pt-20 flex items-center justify-center"><p className="text-gray-600">Please sign in</p></div>;

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <Link to="/host" className="text-gray-600 hover:text-sapphire-600 text-sm font-medium mb-4 inline-block">&larr; Back to dashboard</Link>
        <h1 className="text-2xl font-bold text-gray-900 mb-8">Edit listing</h1>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Title</label>
                <input className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Property type</label>
                <select className="input-field" value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                  {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                </select>
              </div>
              <div className="md:col-span-2 space-y-2">
                <label className="block text-sm font-medium text-gray-700">Description</label>
                <textarea className="input-field" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Street address</label>
                <input className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">City</label>
                <input className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Country</label>
                <input className="input-field" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Zip code</label>
                <input className="input-field" value={form.zipCode} onChange={(e) => setForm({ ...form, zipCode: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Listing currency</label>
                <select className="input-field" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {SUPPORTED_CURRENCIES.map(({ code, name }) => (
                    <option key={code} value={code.toLowerCase()}>{code} — {name}</option>
                  ))}
                </select>
                <p className="text-xs text-amber-700">Changing currency relabels the entered amounts; it does not convert them.</p>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Price per night ({form.currency.toUpperCase()})</label>
                <input type="number" min="0.01" step="0.01" className="input-field" value={form.pricePerNight} onChange={(e) => setForm({ ...form, pricePerNight: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Capacity (guests)</label>
                <input type="number" className="input-field" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Bedrooms</label>
                <input type="number" className="input-field" value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Bathrooms</label>
                <input type="number" className="input-field" value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Cleaning fee ({form.currency.toUpperCase()})</label>
                <input type="number" min="0" step="0.01" className="input-field" value={form.cleaningFee} onChange={(e) => setForm({ ...form, cleaningFee: e.target.value })} />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Service fee ({form.currency.toUpperCase()})</label>
                <input type="number" min="0" step="0.01" className="input-field" value={form.serviceFee} onChange={(e) => setForm({ ...form, serviceFee: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Photos (current + new)</label>
              <div className="flex items-start gap-3">
                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {previewUrls.map((url, i) => (
                    <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-gray-200">
                      <img src={url} className="w-full h-full object-cover" alt="" />
                      <button
                        type="button"
                        onClick={() => removeImage(i)}
                        aria-label={`Remove image ${i + 1}`}
                        className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-7 h-7 flex items-center justify-center"
                      >
                        &times;
                      </button>
                    </div>
                  ))}
                  <div className="aspect-square rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center hover:border-sapphire-400 hover:bg-sapphire-50 transition-colors group">
                    <label className="flex flex-col items-center justify-center gap-2 text-gray-500 group-hover:text-sapphire-600 cursor-pointer">
                      <Plus size={20} className="group-hover:text-sapphire-600" />
                      <span className="text-sm">Add photos</span>
                    </label>
                    <input type="file" multiple accept="image/*" onChange={handleImageChange} className="hidden" />
                  </div>
                </div>
              </div>
            </div>
            <div className="pt-6 border-t border-gray-100 flex justify-between items-center">
              <Link to="/host" className="btn-ghost">Cancel</Link>
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save changes'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};