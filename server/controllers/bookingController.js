const Booking = require('../models/Booking');
const TimeSlot = require('../models/TimeSlot');

// Helper: get date string in local timezone
function getLocalDateStr(d = new Date()) {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

// Standard museum time slots
const STANDARD_TIME_SLOTS = [
  '10:00 AM - 11:30 AM',
  '11:30 AM - 1:00 PM',
  '1:00 PM - 2:30 PM',
  '2:30 PM - 4:00 PM',
  '4:00 PM - 5:30 PM',
  '5:30 PM - 7:00 PM'
];

const MAX_CAPACITY = 120;

/**
 * POST /api/book-ticket
 * Book a ticket with capacity validation
 */
async function bookTicket(req, res) {
  try {
    const { visitorName, email, date, timeSlot, numberOfVisitors, museumSection } = req.body;

    // 1. Validate required fields
    if (!visitorName || !email || !date || !timeSlot || !numberOfVisitors) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['visitorName', 'email', 'date', 'timeSlot', 'numberOfVisitors']
      });
    }

    if (numberOfVisitors < 1 || numberOfVisitors > 20) {
      return res.status(400).json({ error: 'numberOfVisitors must be between 1 and 20' });
    }

    // Validate time slot
    if (!STANDARD_TIME_SLOTS.includes(timeSlot)) {
      return res.status(400).json({
        error: 'Invalid time slot',
        validSlots: STANDARD_TIME_SLOTS
      });
    }

    // 2. Find or create the TimeSlot document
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

    // 3. Check capacity
    if (slotDoc.remainingCapacity < numberOfVisitors) {
      return res.status(400).json({
        error: 'Not enough capacity for this time slot',
        remainingCapacity: slotDoc.remainingCapacity,
        requested: numberOfVisitors
      });
    }

    // 4. Create booking
    const count = await Booking.countDocuments();
    const bookingId = `BK${String(count + 1).padStart(3, '0')}`;

    const booking = new Booking({
      bookingId,
      visitor: visitorName,
      email,
      date,
      timeSlot,
      quantity: numberOfVisitors,
      museumId: museumSection || 'general',
      category: 'General',
      total: 0,
      status: 'Confirmed',
      bookedOn: getLocalDateStr()
    });

    await booking.save();

    // 5. Update TimeSlot capacity
    slotDoc.totalBookings += numberOfVisitors;
    slotDoc.remainingCapacity -= numberOfVisitors;
    await slotDoc.save();

    // 6. Return confirmation
    res.status(201).json({
      message: 'Booking confirmed successfully',
      booking: {
        bookingId: booking.bookingId,
        visitorName: booking.visitor,
        email: booking.email,
        date: booking.date,
        timeSlot: booking.timeSlot,
        numberOfVisitors: booking.quantity,
        status: booking.status,
        createdAt: booking.createdAt
      },
      slotInfo: {
        remainingCapacity: slotDoc.remainingCapacity,
        totalBookings: slotDoc.totalBookings,
        maxCapacity: slotDoc.maxCapacity
      }
    });
  } catch (err) {
    console.error('Book ticket error:', err);
    res.status(500).json({ error: err.message });
  }
}

/**
 * GET /api/available-slots
 * Returns available time slots for a given date
 * Query params: ?date=2026-04-25
 */
async function getAvailableSlots(req, res) {
  try {
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({ error: 'date query parameter is required' });
    }

    // Check if MongoDB is connected
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      // Return default slots when DB is unavailable
      const slots = STANDARD_TIME_SLOTS.map(slotName => ({
        timeSlot: slotName,
        totalBookings: 0,
        remainingCapacity: MAX_CAPACITY,
        maxCapacity: MAX_CAPACITY,
        isFull: false
      }));
      return res.json({
        date,
        slots,
        totalCapacity: MAX_CAPACITY * STANDARD_TIME_SLOTS.length,
        totalBooked: 0,
        source: 'default'
      });
    }

    // Fetch existing slot records for this date
    const existingSlots = await TimeSlot.find({ date });
    const slotMap = {};
    existingSlots.forEach(s => {
      slotMap[s.timeSlot] = s;
    });

    // Build response for all standard time slots
    const slots = STANDARD_TIME_SLOTS.map(slotName => {
      const existing = slotMap[slotName];
      if (existing) {
        return {
          timeSlot: existing.timeSlot,
          totalBookings: existing.totalBookings,
          remainingCapacity: existing.remainingCapacity,
          maxCapacity: existing.maxCapacity,
          isFull: existing.remainingCapacity <= 0
        };
      }
      // No bookings yet — full capacity available
      return {
        timeSlot: slotName,
        totalBookings: 0,
        remainingCapacity: MAX_CAPACITY,
        maxCapacity: MAX_CAPACITY,
        isFull: false
      };
    });

    res.json({
      date,
      slots,
      totalCapacity: MAX_CAPACITY * STANDARD_TIME_SLOTS.length,
      totalBooked: slots.reduce((sum, s) => sum + s.totalBookings, 0)
    });
  } catch (err) {
    console.error('Available slots error:', err);
    res.status(500).json({ error: err.message });
  }
}

module.exports = { bookTicket, getAvailableSlots };
