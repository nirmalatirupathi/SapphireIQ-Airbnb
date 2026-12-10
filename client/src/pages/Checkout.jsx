import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Calendar, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { CurrencyAmount } from '../components/CurrencyAmount';
import { formatCurrency } from '../lib/currency';
import { calculateCheckoutPrice } from './checkoutPricing';

export const Checkout = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [listing, setListing] = useState(null);
  const [form, setForm] = useState({ checkIn: '', checkOut: '', guests: '1' });
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [availability, setAvailability] = useState(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get(`/listings/${id}`);
        setListing(res.data.listing);
      } catch (e) { toast.error('Failed to load listing'); }
      setLoading(false);
    };
    if (!user) navigate('/login');
    load();
  }, [id, user, navigate]);

  useEffect(() => {
    let active = true;
    if (!form.checkIn || !form.checkOut || form.checkOut <= form.checkIn) {
      setAvailability(null);
      setAvailabilityError('');
      setAvailabilityLoading(false);
      return () => {
        active = false;
      };
    }

    setAvailability(null);
    setAvailabilityError('');
    setAvailabilityLoading(true);
    api.get(`/bookings/availability/${id}`, {
      params: { checkIn: form.checkIn, checkOut: form.checkOut },
    })
      .then((res) => {
        if (active) setAvailability(res.data.available);
      })
      .catch((err) => {
        if (active) {
          setAvailabilityError(
            err.response?.data?.message || 'Availability could not be verified right now.'
          );
        }
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, form.checkIn, form.checkOut]);

  const calculate = () => {
    return calculateCheckoutPrice(listing, form.checkIn, form.checkOut);
  };

  const calc = calculate();
  const todayUtc = new Date().toISOString().slice(0, 10);
  const minCheckOut = form.checkIn
    ? new Date(new Date(`${form.checkIn}T00:00:00.000Z`).getTime() + 86400000)
        .toISOString()
        .slice(0, 10)
    : todayUtc;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!calc) { toast.error('Select valid dates'); return; }
    if (availability === false) { toast.error('These dates are not available'); return; }
    setProcessing(true);
    try {
      const res = await api.post('/bookings', {
        listingId: id, checkIn: form.checkIn, checkOut: form.checkOut, guests: parseInt(form.guests, 10),
      });
      setProcessing(false);
      if (res.data.url) { window.location.href = res.data.url; }
      else { navigate(`/booking-confirmation?session_id=${res.data.sessionId}&booking_id=${res.data.bookingId}`); }
    } catch (err) {
      setProcessing(false);
      toast.error(err.response?.data?.message || 'Booking failed');
    }
  };

  if (loading || !listing) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <nav className="flex items-center gap-2 text-sm mb-8">
          <Link to={`/listing/${id}`} className="text-gray-600 hover:text-sapphire-600">Listing</Link>
          <span className="text-gray-400">/</span>
          <span className="text-sapphire-600 font-medium">Checkout</span>
        </nav>

        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center">{listing.title.charAt(0).toUpperCase()}</div>
                <div>
                  <h3 className="font-bold text-gray-900">{listing.title}</h3>
                  <p className="text-sm text-gray-500">{listing.city}, {listing.country}</p>
                </div>
              </div>
              <img src={listing.coverImage || listing.images?.[0]?.url || 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80'} alt={listing.title} className="w-full h-48 object-cover rounded-xl mb-4" />

              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-700">Check-in date</label>
                    <input type="date" min={todayUtc} className="input-field" value={form.checkIn} onChange={(e) => setForm({ ...form, checkIn: e.target.value, checkOut: '' })} required />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-700">Check-out date</label>
                    <input type="date" min={minCheckOut} className="input-field" value={form.checkOut} onChange={(e) => setForm({ ...form, checkOut: e.target.value })} required />
                  </div>
                </div>
                {availabilityLoading && <p className="text-sm text-gray-500">Checking availability...</p>}
                {availability === false && <p className="text-sm text-red-600" role="status">These dates are not available.</p>}
                {availability === true && <p className="text-sm text-green-700" role="status">These dates are available.</p>}
                {availabilityError && <p className="text-sm text-amber-700" role="status">{availabilityError}</p>}
                {form.checkIn && form.checkOut && !calc && (
                  <p className="text-sm text-red-700" role="alert">
                    This listing's price is invalid or cannot be charged in its currency.
                  </p>
                )}
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Number of guests</label>
                  <input type="number" min="1" max={listing.capacity} className="input-field" value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} required />
                </div>
                <button type="submit" disabled={processing || availabilityLoading || availability === false || (form.checkIn && form.checkOut && !calc)} className="btn-primary w-full">
                  {processing ? 'Processing...' : availabilityLoading ? 'Checking availability...' : (<><span>Continue to payment</span><ArrowRight size={18} /></>)}
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sticky top-24">
              <h3 className="font-bold text-gray-900 mb-4">Trip summary</h3>
              <div className="space-y-3 mb-6">
                <div className="flex justify-between items-start gap-4 text-sm">
                  <span className="text-gray-500">Price per night</span>
                  <CurrencyAmount amount={listing.pricePerNight} sourceCurrency={listing.currency || 'USD'} showOriginal className="text-right" />
                </div>
                {calc && (
                  <>
                    <div className="flex justify-between items-start gap-4 text-sm">
                      <span className="text-gray-500">Accommodation · {calc.nights} night(s)</span>
                      <CurrencyAmount amount={calc.subtotal} sourceCurrency={calc.currency} showOriginal className="text-right" />
                    </div>
                    <div className="flex justify-between items-start gap-4 text-sm">
                      <span className="text-gray-500">Cleaning fee</span>
                      <CurrencyAmount amount={calc.cleaningFee} sourceCurrency={calc.currency} showOriginal className="text-right" />
                    </div>
                    <div className="flex justify-between items-start gap-4 text-sm">
                      <span className="text-gray-500">Service fee</span>
                      <CurrencyAmount amount={calc.serviceFee} sourceCurrency={calc.currency} showOriginal className="text-right" />
                    </div>
                  </>
                )}
                <div className="border-t pt-3 flex justify-between items-start gap-4 font-bold text-gray-900">
                  <span>Estimated total</span>
                  <CurrencyAmount
                    amount={calc ? calc.total : listing.pricePerNight}
                    sourceCurrency={calc?.currency || listing.currency || 'USD'}
                    showOriginal
                    className="text-right"
                  />
                </div>
                <p className="text-xs text-gray-500">
                  No tax is currently calculated. Display conversions are estimates; Stripe will charge {formatCurrency(calc ? calc.total : listing.pricePerNight, calc?.currency || listing.currency || 'USD')}.
                </p>
              </div>
              <div className="p-4 bg-sapphire-50 rounded-xl border border-sapphire-100">
                <div className="flex items-start gap-3">
                  <div className="mt-1 text-sapphire-500 w-5 h-5"><div className="w-5 h-5" /></div>
                  <div>
                    <p className="text-sm text-sapphire-800 font-medium">Secure payment in {(listing.currency || 'USD').toUpperCase()}</p>
                    <p className="text-xs text-sapphire-600">Stripe charges the listing currency shown above; your display preference does not change the payment amount.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};