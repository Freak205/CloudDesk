const mongoose = require('mongoose');
const Counter = require('./Counter');
const { PRIORITIES, STATUSES, CATEGORIES } = require('../utils/constants');

const CLOSED_STATES = ['Resolved', 'Closed'];

// NOTE: Mongoose does not enforce foreign keys. Services must verify that the
// referenced reportedBy/assignedTo users exist (and are active) before saving.
const incidentSchema = new mongoose.Schema(
  {
    incidentId: { type: String, unique: true, immutable: true },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [150, 'Title must be at most 150 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [5000, 'Description must be at most 5000 characters'],
    },
    priority: { type: String, enum: PRIORITIES, default: 'Medium' },
    // Derived from priority (Low=1..Critical=4) so sorting by severity works; never set by clients.
    priorityRank: { type: Number, default: 2, select: false },
    status: { type: String, enum: STATUSES, default: 'Open' },
    category: {
      type: String,
      enum: CATEGORIES,
      required: [true, 'Category is required'],
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'reportedBy is required'],
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolutionDetails: {
      type: String,
      trim: true,
      maxlength: [2000, 'Resolution details must be at most 2000 characters'],
      default: '',
    },
    resolvedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
    toObject: { versionKey: false },
  }
);

incidentSchema.index({ status: 1, priority: 1 });
incidentSchema.index({ assignedTo: 1, status: 1 });
incidentSchema.index({ reportedBy: 1 });
incidentSchema.index({ createdAt: -1 });
incidentSchema.index({ category: 1 });
incidentSchema.index({ priorityRank: -1, createdAt: -1 });
incidentSchema.index({ title: 'text', description: 'text' });

// Mongoose 9: async hooks take no `next`.
incidentSchema.pre('validate', async function generateIncidentId() {
  if (this.isNew && !this.incidentId) {
    const n = await Counter.next('incident');
    this.incidentId = `INC-${String(n).padStart(4, '0')}`;
  }
});

incidentSchema.pre('validate', function setPriorityRank() {
  const rank = PRIORITIES.indexOf(this.priority) + 1;
  if (rank > 0) this.priorityRank = rank;
});

incidentSchema.pre('validate', function resolutionRules() {
  const done = CLOSED_STATES.includes(this.status);
  if (done) {
    if (!this.resolutionDetails || !this.resolutionDetails.trim()) {
      this.invalidate(
        'resolutionDetails',
        'Resolution details are required when status is Resolved or Closed'
      );
    }
    if (!this.resolvedAt) this.resolvedAt = new Date();
  } else if (this.resolvedAt) {
    this.resolvedAt = null;
  }
});

module.exports = mongoose.model('Incident', incidentSchema);
