import mongoose from 'mongoose';

const adminAuditLogSchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: {
      type: String,
      enum: ['suspend', 'reactivate', 'approve', 'reject', 'report', 'unreport'],
      required: true,
    },
    entityType: {
      type: String,
      enum: ['user', 'listing', 'review'],
      required: true,
    },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    timestamp: { type: Date, required: true, default: Date.now, immutable: true },
    reason: { type: String, trim: true, maxLength: 500, default: '' },
  },
  { versionKey: false }
);

adminAuditLogSchema.index({ admin: 1, timestamp: -1 });
adminAuditLogSchema.index({ entityType: 1, entityId: 1, timestamp: -1 });
adminAuditLogSchema.index(
  { entityType: 1, action: 1, entityId: 1 },
  { name: 'entityType_action_entityId_admin_queue_idx' }
);

export default mongoose.model('AdminAuditLog', adminAuditLogSchema);
