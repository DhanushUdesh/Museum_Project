const express = require('express');
const router = express.Router();
const { bookTicket, getAvailableSlots } = require('../controllers/bookingController');

// POST /api/book-ticket — book a ticket with capacity validation
router.post('/', bookTicket);

module.exports = router;
