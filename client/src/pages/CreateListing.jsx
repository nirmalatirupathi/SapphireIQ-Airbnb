import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { usePlacesAutocomplete } from '../components/GoogleMap';
import { AMENITIES, PROPERTY_TYPES } from '../constants/listingOptions';
import {
  createListingFormData,
  formatListingApiError,
  mergePlaceDetails,
  validateListingImage,
} from './listingForm';
import { SUPPORTED_CURRENCIES } from '../lib/currency';
import { useCurrency } from '../context/CurrencyContext';

export const CreateListing = () => {
  const { user } = useAuth();
  const { currency: preferredCurrency } = useCurrency();
  const navigate = useNavigate();
  const addressInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const [form, setForm] = useState({
    title: '', description: '', propertyType: 'apartment', address: '', city: '', state: '', country: '', zipCode: '',
    pricePerNight: '', currency: preferredCurrency.toLowerCase(), cleaningFee: '', serviceFee: '', capacity: '', bedrooms: '', bathrooms: '',
    amenities: [], cancellationPolicy: 'moderate', checkInTime: '15:00', checkOutTime: '11:00',
    lat: '', lng: '',
  });
  const [images, setImages] = useState([]);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [loading, setLoading] = useState(false);
  const previewUrlsRef = useRef(previewUrls);
  previewUrlsRef.current = previewUrls;

  useEffect(() => () => {
    previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  usePlacesAutocomplete(addressInputRef, (place) => {
    setForm((current) => mergePlaceDetails(current, place));
  });

  const handleImageChange = (e) => {
    const input = e.currentTarget;
    const files = Array.from(input.files || []);
    input.value = '';
    const validFiles = [];
    const errors = new Set();
    files.forEach((file) => {
      const error = validateListingImage(file);
      if (error) errors.add(error);
      else validFiles.push(file);
    });
    if (errors.size > 0) toast.error([...errors].join('. '));
    if (images.length + validFiles.length > 10) {
      toast.error('Max 10 images');
      return;
    }
    if (validFiles.length === 0) return;
    const previews = validFiles.map((file) => URL.createObjectURL(file));
    setImages((current) => [...current, ...validFiles]);
    setPreviewUrls(prev => [...prev, ...previews]);
  };

  const removeImage = (idx) => {
    const previewUrl = previewUrls[idx];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImages((current) => current.filter((_, i) => i !== idx));
    setPreviewUrls((current) => current.filter((_, i) => i !== idx));
  };

  const toggleAmenity = (a) => {
    setForm({ ...form, amenities: form.amenities.includes(a) ? form.amenities.filter(x => x !== a) : [...form.amenities, a] });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (images.length === 0) {
      toast.error('Add at least one photo before publishing this listing');
      return;
    }
    setLoading(true);
    try {
      const formData = createListingFormData(form, images);
      await api.post('/listings', formData);
      toast.success('Listing created!');
      navigate('/host');
    } catch (err) {
      toast.error(formatListingApiError(err.response?.data, 'Failed to create listing'));
    } finally {
      setLoading(false);
    }
  };

  if (!user) return <div className="min-h-screen pt-20 flex items-center justify-center"><p className="text-gray-600">Please sign in</p></div>;
  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <Link to="/host" className="text-gray-600 hover:text-sapphire-600 text-sm font-medium mb-4 inline-block">&larr; Back to dashboard</Link>
        <h1 className="text-2xl font-bold text-gray-900 mb-8">Create a listing</h1>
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
                <input ref={addressInputRef} className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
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
                <select
                  className="input-field"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  required
                >
                  {SUPPORTED_CURRENCIES.map(({ code, name }) => (
                    <option key={code} value={code.toLowerCase()}>{code} — {name}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500">Nightly price and both fees use this currency.</p>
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
              <label className="block text-sm font-medium text-gray-700">Amenities</label>
              <div className="flex flex-wrap gap-2">
                {AMENITIES.map(a => (
                  <button key={a} type="button" onClick={() => toggleAmenity(a)} className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${form.amenities.includes(a) ? 'bg-sapphire-100 border-sapphire-200 text-sapphire-700' : 'bg-white border-gray-200 text-gray-600 hover:border-sapphire-300'}`}>{a}</button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Photos</label>
              <div className="flex items-start gap-3">
                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {previewUrls.map((url, i) => (
                    <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-gray-200">
                      <img src={url} className="w-full h-full object-cover" alt="" />
                      <button type="button" onClick={() => removeImage(i)} className="absolute top-1 right-1 bg-black/50 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs">&times;</button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="aspect-square rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center hover:border-sapphire-400 hover:bg-sapphire-50 transition-colors group"
                    aria-label="Add photos"
                  >
                    <span className="flex flex-col items-center justify-center gap-2 text-gray-500 group-hover:text-sapphire-600">
                      <Plus size={20} className="group-hover:text-sapphire-600" />
                      <span className="text-sm">Add photos</span>
                    </span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleImageChange}
                    className="hidden"
                    aria-label="Select listing photos"
                  />
                </div>
                <p className="text-xs text-gray-500 mt-2">Add at least one photo. Max 10 images, 10 MB each. JPEG, PNG, or WebP only; first image is cover.</p>
              </div>
            </div>
            <div className="pt-6 border-t border-gray-100 flex justify-between items-center">
              <button type="button" disabled={loading} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={loading} className="btn-primary">{loading ? 'Creating...' : 'Publish listing'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};