import mongoose from 'mongoose';

const cloudinaryCleanupJobSchema = new mongoose.Schema(
  {
    publicId: { type: String, required: true },
    attempt: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    nextRetryAt: { type: Date, required: true },
    lastError: { type: String, default: '' },
    claimedUntil: { type: Date, default: null },
    claimedBy: { type: String, default: null },
    status: { type: String, enum: ['pending', 'exhausted'], default: 'pending' },
  },
  { timestamps: true }
);

cloudinaryCleanupJobSchema.index({ nextRetryAt: 1, claimedUntil: 1 });
cloudinaryCleanupJobSchema.index({ publicId: 1 });

export default mongoose.model('CloudinaryCleanupJob', cloudinaryCleanupJobSchema);
