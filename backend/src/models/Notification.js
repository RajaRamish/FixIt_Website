const mongoose = require('mongoose');
const { NOTIFICATION_TYPES } = require('../constants/notificationTypes');

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      required: true,
      enum: { values: Object.values(NOTIFICATION_TYPES), message: 'Invalid notification type' },
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date },

    // ---- Internal (never returned by the API) ----
    // One value per (event, recipient). The unique index makes a second notification for the
    // same event impossible, even when two requests trigger it at the same moment.
    dedupeKey: { type: String, required: true },
  },
  { timestamps: true }
);

// "My notifications, newest first" (optionally only the unread ones) and the unread badge.
notificationSchema.index({ recipient: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true });
// Admin statistics by type.
notificationSchema.index({ type: 1, createdAt: -1 });

notificationSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    delete ret.dedupeKey;
    return ret;
  },
});

module.exports = mongoose.model('Notification', notificationSchema);
