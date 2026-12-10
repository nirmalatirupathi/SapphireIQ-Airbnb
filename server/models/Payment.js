import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../utils/money.js';

const paymentSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: 'usd',
      lowercase: true,
    },
    status: {
      type: String,
      enum: ['pending', 'succeeded', 'failed', 'refunded', 'cancelled', 'expired', 'refund_pending'],
      default: 'pending',
      index: true,
    },
    stripeSessionId: { type: String, default: undefined },
    stripePaymentIntentId: { type: String, default: undefined },
    stripeRefundId: { type: String, default: '' },
    stripeReceiptUrl: { type: String, default: '' },
    paymentMethod: { type: String, default: '' },
  },
  { timestamps: true }
);

paymentSchema.index({ stripeSessionId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ createdAt: -1 }, { name: 'createdAt_admin_analytics_idx' });

export default mongoose.model('Payment', paymentSchema);