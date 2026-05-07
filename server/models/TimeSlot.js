const mongoose = require('mongoose');

const timeSlotSchema = new mongoose.Schema({
  date: { type: String, required: true },           // "2026-04-25"
  timeSlot: { type: String, required: true },       // "10:00 AM - 11:30 AM"
  totalBookings: { type: Number, default: 0 },      // current booked visitors
  remainingCapacity: { type: Number, default: 120 },
  maxCapacity: { type: Number, default: 120 }
}, { timestamps: true });

// Ensure one document per date+timeSlot combination
timeSlotSchema.index({ date: 1, timeSlot: 1 }, { unique: true });

module.exports = mongoose.model('TimeSlot', timeSlotSchema);
