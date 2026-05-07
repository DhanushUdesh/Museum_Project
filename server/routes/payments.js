const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const crypto = require('node:crypto');
const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const TimeSlot = require('../models/TimeSlot');

// Helper: get date string in local timezone
function getLocalDateStr(d = new Date()) {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

const MAX_CAPACITY = 120;

// Initialize Razorpay
const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
const razorpayConfigured = Boolean(razorpayKeyId && razorpayKeySecret);

const razorpay = razorpayConfigured
  ? new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpayKeySecret,
    })
  : null;

// GET /api/payments — all payments
router.get('/', async (req, res) => {
  try {
    const { status, method } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (method) filter.method = method;
    const payments = await Payment.find(filter).sort({ createdAt: -1 });
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/payments/create-order — create Razorpay order + Booking record
router.post('/create-order', async (req, res) => {
  try {
    const {
      amount, currency = 'INR', receipt,
      // Booking details from frontend
      bookingId, museumId, museumName, date, timeSlot,
      category, breakdown, quantity, visitor, email, mobile
    } = req.body;

    if (!amount) {
      return res.status(400).json({ error: 'Amount is required' });
    }

    // Create the Booking record NOW (status = Pending) so it shows in admin
    let savedBooking = null;
    try {
      const existingBooking = bookingId ? await Booking.findOne({ bookingId }) : null;
      if (!existingBooking) {
        const count = await Booking.countDocuments();
        const newBookingId = bookingId || `BK${String(count + 1).padStart(3, '0')}`;

        savedBooking = new Booking({
          bookingId: newBookingId,
          visitor: visitor || 'Guest',
          email: email || '',
          date: date || getLocalDateStr(),
          timeSlot: timeSlot || '10:00 AM - 11:30 AM',
          museumId: museumId || 'general',
          category: category || 'Adult',
          quantity: parseInt(quantity) || 1,
          total: amount,
          status: 'Pending',
          bookedOn: getLocalDateStr()
        });
        await savedBooking.save();

        // Update TimeSlot capacity
        if (date && timeSlot) {
          let slotDoc = await TimeSlot.findOne({ date, timeSlot });
          if (!slotDoc) {
            slotDoc = new TimeSlot({
              date, timeSlot,
              totalBookings: 0,
              remainingCapacity: MAX_CAPACITY,
              maxCapacity: MAX_CAPACITY
            });
          }
          const numVisitors = parseInt(quantity) || 1;
          slotDoc.totalBookings += numVisitors;
          slotDoc.remainingCapacity = Math.max(0, slotDoc.remainingCapacity - numVisitors);
          await slotDoc.save();
        }
      }
    } catch (bookingErr) {
      console.error('Booking creation in create-order:', bookingErr.message);
    }

    // If Razorpay is configured, create real order
    if (razorpayConfigured && razorpay) {
      const options = {
        amount: Math.round(amount * 100), // convert to paise
        currency,
        receipt: receipt || `receipt_${Date.now()}`,
      };
      const order = await razorpay.orders.create(options);
      return res.json({
        ...order,
        bookingId: savedBooking?.bookingId || bookingId
      });
    }

    // Fallback: no Razorpay configured — simulate success
    const fakeOrderId = 'order_sim_' + Date.now();
    const fakePaymentId = 'pay_sim_' + Date.now();

    // Create payment record immediately
    const payment = new Payment({
      paymentId: fakePaymentId,
      bookingId: savedBooking?.bookingId || bookingId,
      amount: amount,
      method: 'Simulated',
      status: 'Success',
      date: getLocalDateStr(),
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    });
    await payment.save();

    // Update booking to confirmed
    if (savedBooking) {
      savedBooking.status = 'Confirmed';
      savedBooking.paymentId = fakePaymentId;
      await savedBooking.save();
    }

    return res.json({
      id: fakeOrderId,
      amount: Math.round(amount * 100),
      currency,
      status: 'created',
      bookingId: savedBooking?.bookingId || bookingId,
      simulated: true,
      paymentId: fakePaymentId
    });
  } catch (err) {
    console.error('Create Order Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/payments/verify — verify Razorpay signature
router.post('/verify', async (req, res) => {
  try {
    if (!razorpayConfigured || !razorpay) {
      // If simulated, just return success
      return res.json({ status: 'success', message: 'Payment verified (simulated)', paymentId: req.body.razorpay_payment_id || 'simulated' });
    }

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      bookingId,
      amount
    } = req.body;

    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac("sha256", razorpayKeySecret)
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign) {
      // Payment Verified!
      const now = new Date();
      
      // 1. Create Payment record
      const payment = new Payment({
        paymentId: razorpay_payment_id,
        bookingId: bookingId,
        amount: amount,
        method: req.body.method || 'Card',
        status: 'Success',
        date: getLocalDateStr(now),
        time: now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
      });
      await payment.save();

      // 2. Update Booking status to Confirmed
      if (bookingId) {
        await Booking.findOneAndUpdate(
          { bookingId: bookingId },
          { status: 'Confirmed', paymentId: razorpay_payment_id }
        );
      }

      return res.json({ status: 'success', message: 'Payment verified successfully', paymentId: razorpay_payment_id });
    } else {
      return res.status(400).json({ status: 'error', message: 'Invalid signature' });
    }
  } catch (err) {
    console.error('Verification Error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
