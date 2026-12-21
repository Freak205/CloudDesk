const mongoose = require('mongoose');

// Services must verify the referenced incident and author exist (no FK enforcement).
const commentSchema = new mongoose.Schema(
  {
    incident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: [true, 'Incident is required'],
      index: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author is required'],
    },
    content: {
      type: String,
      required: [true, 'Content is required'],
      trim: true,
      minlength: [1, 'Content must not be empty'],
      maxlength: [2000, 'Content must be at most 2000 characters'],
    },
  },
  { timestamps: true, toJSON: { versionKey: false }, toObject: { versionKey: false } }
);

commentSchema.index({ incident: 1, createdAt: 1 });

module.exports = mongoose.model('Comment', commentSchema);
