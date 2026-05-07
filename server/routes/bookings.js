const express = require('express');
const router = express.Router();
const Booking = require('../models/Booking');
const TimeSlot = require('../models/TimeSlot');

// Helper: get date string in local timezone
function getLocalDateStr(d = new Date()) {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

const MAX_CAPACITY = 120;

// GET /api/bookings — all bookings (with optional filters)
router.get('/', async (req, res) => {
  try {
    const { museumId, status, date } = req.query;
    const filter = {};
    if (museumId) filter.museumId = museumId;
    if (status) filter.status = status;
    if (date) filter.date = date;
    const bookings = await Booking.find(filter).sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/:id — one booking
router.get('/:id', async (req, res) => {
  try {
    const booking = await Booking.findOne({ bookingId: req.params.id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json(booking);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings — create new booking
router.post('/', async (req, res) => {
  try {
    // Auto-generate bookingId
    const count = await Booking.countDocuments();
    const bookingId = `BK${String(count + 1).padStart(3, '0')}`;
    const booking = new Booking({
      ...req.body,
      bookingId,
      bookedOn: getLocalDateStr()
    });
    await booking.save();

    // Update TimeSlot capacity tracking
    const { date, timeSlot, quantity } = req.body;
    const numVisitors = parseInt(quantity) || 1;
    if (date && timeSlot) {
      let slotDoc = await TimeSlot.findOne({ date, timeSlot });
      if (!slotDoc) {
        slotDoc = new TimeSlot({
          date,
          timeSlot,
          totalBookings: 0,
          remainingCapacity: MAX_CAPACITY,
          maxCapacity: MAX_CAPACITY
        });
      }
      slotDoc.totalBookings += numVisitors;
      slotDoc.remainingCapacity = Math.max(0, slotDoc.remainingCapacity - numVisitors);
      await slotDoc.save();
    }

    res.status(201).json(booking);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/bookings/:id — update booking status
router.patch('/:id', async (req, res) => {
  try {
    const booking = await Booking.findOneAndUpdate(
      { bookingId: req.params.id },
      req.body,
      { new: true }
    );
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json(booking);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
