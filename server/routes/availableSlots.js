const express = require('express');
const router = express.Router();
const { getAvailableSlots } = require('../controllers/bookingController');

// GET /api/available-slots?date=2026-04-25
router.get('/', getAvailableSlots);

module.exports = router;
