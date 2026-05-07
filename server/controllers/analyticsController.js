const Booking = require('../models/Booking');
const TimeSlot = require('../models/TimeSlot');
const mongoose = require('mongoose');

// Helper: get date string in local timezone (avoids UTC mismatch)
function getLocalDateStr(d = new Date()) {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * GET /api/admin/booking-stats
 * Returns booking counts for today, this week, this month
 */
async function getBookingStats(req, res) {
  try {
    if (!isDbConnected()) {
      return res.json({
        today: { bookings: 0, visitors: 0 },
        thisWeek: { bookings: 0, visitors: 0 },
        thisMonth: { bookings: 0, visitors: 0 },
        source: 'default'
      });
    }

    const now = new Date();
    const today = getLocalDateStr(now);

    // Start of week (Monday)
    const dayOfWeek = now.getDay();
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - mondayOffset);
    const weekStartStr = getLocalDateStr(weekStart);

    // Start of month
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    const [todayCount, weekCount, monthCount] = await Promise.all([
      Booking.countDocuments({ bookedOn: today }),
      Booking.countDocuments({ bookedOn: { $gte: weekStartStr } }),
      Booking.countDocuments({ bookedOn: { $gte: monthStart } })
    ]);

    // Also get total visitor counts (sum of quantity)
    const [todayVisitors, weekVisitors, monthVisitors] = await Promise.all([
      Booking.aggregate([
        { $match: { bookedOn: today } },
        { $group: { _id: null, total: { $sum: '$quantity' } } }
      ]),
      Booking.aggregate([
        { $match: { bookedOn: { $gte: weekStartStr } } },
        { $group: { _id: null, total: { $sum: '$quantity' } } }
      ]),
      Booking.aggregate([
        { $match: { bookedOn: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$quantity' } } }
      ])
    ]);

    res.json({
      today: {
        bookings: todayCount,
        visitors: todayVisitors[0]?.total || 0
      },
      thisWeek: {
        bookings: weekCount,
        visitors: weekVisitors[0]?.total || 0
      },
      thisMonth: {
        bookings: monthCount,
        visitors: monthVisitors[0]?.total || 0
      }
    });
  } catch (err) {
    console.error('Booking stats error:', err);
    res.status(500).json({ error: err.message });
  }
}

/**
 * GET /api/admin/slot-analysis
 * Returns booking counts grouped by time slot
 */
async function getSlotAnalysis(req, res) {
  try {
    const { date } = req.query; // optional date filter

    if (!isDbConnected()) {
      return res.json({ date: date || 'all', slots: [], source: 'default' });
    }

    const matchStage = {};
    if (date) matchStage.date = date;

    // From TimeSlot collection
    const slotData = await TimeSlot.find(matchStage).sort({ timeSlot: 1 });

    if (slotData.length > 0) {
      const analysis = slotData.map(slot => ({
        timeSlot: slot.timeSlot,
        totalBookings: slot.totalBookings,
        remainingCapacity: slot.remainingCapacity,
        maxCapacity: slot.maxCapacity,
        occupancyPercent: Math.round((slot.totalBookings / slot.maxCapacity) * 100)
      }));

      return res.json({ date: date || 'all', slots: analysis });
    }

    // Fallback: aggregate from Booking collection
    const pipeline = [
      ...(date ? [{ $match: { date } }] : []),
      {
        $group: {
          _id: '$timeSlot',
          count: { $sum: 1 },
          totalVisitors: { $sum: '$quantity' }
        }
      },
      { $sort: { _id: 1 } }
    ];

    const results = await Booking.aggregate(pipeline);

    res.json({
      date: date || 'all',
      slots: results.map(r => ({
        timeSlot: r._id,
        bookingCount: r.count,
        totalVisitors: r.totalVisitors
      }))
    });
  } catch (err) {
    console.error('Slot analysis error:', err);
    res.status(500).json({ error: err.message });
  }
}

/**
 * GET /api/admin/visitor-trends
 * Returns booking trends grouped by date
 */
async function getVisitorTrends(req, res) {
  try {
    const { days = 30 } = req.query;

    if (!isDbConnected()) {
      return res.json({ period: `last ${days} days`, trends: [], source: 'default' });
    }

    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - parseInt(days));
    const startDate = getLocalDateStr(daysAgo);

    const pipeline = [
      { $match: { bookedOn: { $gte: startDate } } },
      {
        $group: {
          _id: '$bookedOn',
          bookings: { $sum: 1 },
          visitors: { $sum: '$quantity' }
        }
      },
      { $sort: { _id: 1 } }
    ];

    const results = await Booking.aggregate(pipeline);

    res.json({
      period: `last ${days} days`,
      trends: results.map(r => ({
        date: r._id,
        bookings: r.bookings,
        visitors: r.visitors
      }))
    });
  } catch (err) {
    console.error('Visitor trends error:', err);
    res.status(500).json({ error: err.message });
  }
}

/**
 * GET /api/admin/crowd-predictions
 * Proxy to the ML service for crowd predictions
 */
async function getCrowdPredictions(req, res) {
  try {
    const { date } = req.query;
    const mlServiceUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
    const url = date
      ? `${mlServiceUrl}/predict-crowd?date=${date}`
      : `${mlServiceUrl}/predict-crowd`;

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`ML service responded with status ${response.status}`);
    }

    const predictions = await response.json();
    res.json(predictions);
  } catch (err) {
    console.error('Crowd predictions error:', err.message);
    // Return fallback predictions if ML service is unavailable
    const fallbackSlots = [
      '10:00 AM - 11:30 AM', '11:30 AM - 1:00 PM', '1:00 PM - 2:30 PM',
      '2:30 PM - 4:00 PM', '4:00 PM - 5:30 PM', '5:30 PM - 7:00 PM'
    ];

    res.json({
      date: req.query.date || new Date().toISOString().split('T')[0],
      predictions: fallbackSlots.map(slot => ({
        timeSlot: slot,
        predictedVisitors: Math.floor(Math.random() * 80) + 20,
        crowdLevel: 'Medium',
        confidence: 0.0,
        source: 'fallback'
      })),
      modelStatus: 'ML service unavailable - showing estimated data',
      source: 'fallback'
    });
  }
}

module.exports = { getBookingStats, getSlotAnalysis, getVisitorTrends, getCrowdPredictions };
