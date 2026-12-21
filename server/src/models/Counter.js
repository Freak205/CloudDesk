const mongoose = require('mongoose');

// One document per named sequence (e.g. "incident"). Incremented atomically with $inc.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.statics.next = async function next(name) {
  const doc = await this.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return doc.seq;
};

module.exports = mongoose.model('Counter', counterSchema);
