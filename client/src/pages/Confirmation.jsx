import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle, Clock, XCircle } from 'lucide-react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { getPaymentConfirmationState } from './confirmationState';
import { CurrencyAmount } from '../components/CurrencyAmount';

export const Confirmation = () => {
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const params = new URLSearchParams(window.location.search);
  const bookingId = params.get('booking_id');

  useEffect(() => {
    if (!bookingId) {
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const res = await api.get(`/bookings/${bookingId}`);
        setBooking(res.data);
      } catch (e) {
        toast.error('Failed to load booking');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [bookingId]);

  const confirmationState = getPaymentConfirmationState(booking);
  const statusContent = {
    paid: {
      title: 'Booking confirmed!',
      message: 'Your payment has been confirmed by the server.',
      payment: 'Paid via Stripe',
      color: 'text-green-600',
    },
    pending: {
      title: 'Payment processing',
      message: 'Your booking will be confirmed after Stripe verifies the payment.',
      payment: 'Awaiting payment confirmation',
      color: 'text-amber-700',
    },
    cancelling: {
      title: 'Cancellation processing',
      message: 'Your booking cancellation and any required refund are being processed.',
      payment: 'Cancellation processing',
      color: 'text-amber-700',
    },
    failed: {
      title: 'Payment failed',
      message: 'The payment was not completed. Your dates are no longer reserved.',
      payment: 'Payment failed',
      color: 'text-red-600',
    },
    expired: {
      title: 'Checkout expired',
      message: 'The checkout session expired before payment was completed.',
      payment: 'Payment expired',
      color: 'text-gray-600',
    },
    cancelled: {
      title: 'Booking cancelled',
      message: 'This booking is no longer active.',
      payment: 'Payment cancelled',
      color: 'text-gray-600',
    },
    refund_pending: {
      title: 'Refund processing',
      message: 'The booking is cancelled and Stripe is processing the refund.',
      payment: 'Refund processing',
      color: 'text-amber-700',
    },
    refunded: {
      title: 'Booking cancelled and refunded',
      message: 'Stripe has confirmed the refund for this booking.',
      payment: 'Refunded via Stripe',
      color: 'text-gray-600',
    },
    unavailable: {
      title: 'Booking status unavailable',
      message: 'Sign in as the booking guest and open the booking from My Trips.',
      payment: 'Status not verified',
      color: 'text-gray-600',
    },
  }[confirmationState];
  const StatusIcon =
    confirmationState === 'paid' || confirmationState === 'refunded'
      ? CheckCircle
      :       confirmationState === 'pending' ||
      confirmationState === 'cancelling' ||
      confirmationState === 'refund_pending'
        ? Clock
        : confirmationState === 'unavailable'
          ? AlertCircle
          : XCircle;

  if (loading) return (
    <div className="min-h-screen pt-20 flex items-center justify-center">
      <div className="animate-pulse h-64 w-96 bg-gray-200 rounded-2xl" />
    </div>
  );

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-12 text-center">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6 ${confirmationState === 'paid' || confirmationState === 'refunded' ? 'bg-green-100' : 'bg-gray-100'} ${statusContent.color}`}>
          <StatusIcon size={32} />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">{statusContent.title}</h1>
        <p className="text-gray-600 mb-8">{statusContent.message}</p>

        {booking && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 mb-8">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-gray-200 flex items-center justify-center">{booking.listing?.title?.charAt(0)?.toUpperCase() || 'P'}</div>
              <div>
                <h3 className="font-bold text-gray-900">{booking.listing?.title || 'Your stay'}</h3>
                <p className="text-sm text-gray-500">{booking.listing?.address || ''}, {booking.listing?.city || ''}</p>
              </div>
            </div>
            <div className="space-y-3 text-sm mb-6">
              <div className="flex justify-between"><span className="text-gray-500">Check-in</span><span>{new Date(booking.checkIn).toLocaleDateString()}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Check-out</span><span>{new Date(booking.checkOut).toLocaleDateString()}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Guests</span><span>{booking.guests}</span></div>
              <div className="flex justify-between font-bold text-gray-900">
                <span className="text-gray-500">{confirmationState === 'paid' ? 'Total paid' : 'Booking total'}</span>
                <CurrencyAmount amount={booking.totalPrice} sourceCurrency={booking.currency || 'USD'} showOriginal className="text-right" />
              </div>
            </div>
            <p className={`text-xs ${statusContent.color}`}>Payment status: {statusContent.payment}</p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/my-trips" className="btn-primary flex-1 sm:w-auto">
            View my trips
          </Link>
        </div>
      </div>
    </div>
  );
};