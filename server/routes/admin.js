const express = require('express');
const router = express.Router();
const { getBookingStats, getSlotAnalysis, getVisitorTrends, getCrowdPredictions } = require('../controllers/analyticsController');

// GET /api/admin/booking-stats — today/week/month stats
router.get('/booking-stats', getBookingStats);

// GET /api/admin/slot-analysis — bookings grouped by time slot
router.get('/slot-analysis', getSlotAnalysis);

// GET /api/admin/visitor-trends — bookings grouped by date
router.get('/visitor-trends', getVisitorTrends);

// GET /api/admin/crowd-predictions — ML crowd predictions proxy
router.get('/crowd-predictions', getCrowdPredictions);

module.exports = router;
