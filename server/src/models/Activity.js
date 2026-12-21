const mongoose = require('mongoose');
const { ACTIVITY_ACTIONS } = require('../utils/constants');

// Services must verify the referenced incident and user exist (no FK enforcement).
const activitySchema = new mongoose.Schema(
  {
    incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: [true, 'Incident is required'] },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'performedBy is required'] },
    action: { type: String, enum: ACTIVITY_ACTIONS, required: [true, 'Action is required'] },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [500, 'Description must be at most 500 characters'],
    },
    previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: { versionKey: false },
    toObject: { versionKey: false },
  }
);

activitySchema.index({ incident: 1, createdAt: -1 });
activitySchema.index({ createdAt: -1 });

module.exports = mongoose.model('Activity', activitySchema);
