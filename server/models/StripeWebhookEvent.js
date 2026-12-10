import mongoose from 'mongoose';

const stripeWebhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    objectId: { type: String, default: '' },
    status: {
      type: String,
      enum: ['received', 'processing', 'processed', 'failed'],
      default: 'received',
      index: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    leaseUntil: { type: Date, default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

stripeWebhookEventSchema.index({ status: 1, leaseUntil: 1 });

export default mongoose.model('StripeWebhookEvent', stripeWebhookEventSchema);
