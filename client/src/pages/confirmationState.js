export const getPaymentConfirmationState = (booking) => {
  if (!booking) return 'unavailable';
  if (
    ['confirmed', 'completed'].includes(booking.status) &&
    booking.paymentStatus === 'paid'
  ) {
    return 'paid';
  }
  if (booking.status === 'cancelling') return 'cancelling';
  if (booking.paymentStatus === 'refund_pending') return 'refund_pending';
  if (booking.paymentStatus === 'refunded') return 'refunded';
  if (booking.paymentStatus === 'expired') return 'expired';
  if (booking.paymentStatus === 'failed') return 'failed';
  if (
    booking.paymentStatus === 'cancelled' ||
    booking.status === 'cancelled' ||
    booking.status === 'rejected'
  ) {
    return 'cancelled';
  }
  return 'pending';
};
