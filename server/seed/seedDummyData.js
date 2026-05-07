/**
 * Seed script — inserts dummy bookings, timeslots and payments
 * into the local MongoDB so the admin dashboard has data to display.
 *
 * Usage:  node seed/seedDummyData.js
 */

const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('node:path');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const Booking = require('../models/Booking');
const TimeSlot = require('../models/TimeSlot');
const Payment = require('../models/Payment');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://museumAdmin@ac-brfjk9r-shard-00-00.hruj3yk.mongodb.net:27017,ac-brfjk9r-shard-00-01.hruj3yk.mongodb.net:27017,ac-brfjk9r-shard-00-02.hruj3yk.mongodb.net:27017/museumdb?ssl=true&replicaSet=atlas-houo2w-shard-0&authSource=admin&retryWrites=true&w=majority';

const TIME_SLOTS = [
  '10:00 AM - 11:30 AM',
  '11:30 AM - 1:00 PM',
  '1:00 PM - 2:30 PM',
  '2:30 PM - 4:00 PM',
  '4:00 PM - 5:30 PM',
  '5:30 PM - 7:00 PM'
];

const CATEGORIES = [
  { name: 'Adult', price: 300 },
  { name: 'Child', price: 100 },
  { name: 'Student', price: 150 },
  { name: 'Senior Citizen', price: 150 },
  { name: 'Foreign National', price: 650 }
];

const MUSEUMS = ['visvesvaraya', 'hal-aerospace', 'science-gallery'];
const MUSEUM_NAMES = {
  'visvesvaraya': 'Visvesvaraya Museum',
  'hal-aerospace': 'HAL Aerospace Museum',
  'science-gallery': 'Science Gallery Bengaluru'
};

const NAMES = [
  'Aarav Sharma', 'Priya Patel', 'Rahul Kumar', 'Sneha Reddy', 'Vikram Singh',
  'Ananya Gupta', 'Rohan Mehta', 'Kavya Nair', 'Arjun Das', 'Meera Iyer',
  'Aditya Joshi', 'Divya Rao', 'Karthik Menon', 'Neha Verma', 'Siddharth Bhat',
  'Lakshmi Sundaram', 'Amit Deshmukh', 'Pooja Hegde', 'Varun Kulkarni', 'Riya Saxena',
  'Deepak Mishra', 'Swathi Ramesh', 'Nikhil Agarwal', 'Tanvi Choudhary', 'Harsh Pandey'
];

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function dateStr(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

async function seed() {
  console.log('Connecting to MongoDB:', MONGODB_URI);
  await mongoose.connect(MONGODB_URI);
  console.log('Connected!');

  // Clear existing data
  await Booking.deleteMany({});
  await TimeSlot.deleteMany({});
  await Payment.deleteMany({});
  console.log('Cleared existing data.');

  const bookings = [];
  const timeSlotMap = {};
  const payments = [];
  let bookingCount = 0;

  // Generate bookings for the past 14 days + today + next 3 days
  for (let dayOffset = -14; dayOffset <= 3; dayOffset++) {
    const date = dateStr(dayOffset);
    // More bookings on weekends
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
    const numBookings = isWeekend ? Math.floor(Math.random() * 6) + 6 : Math.floor(Math.random() * 5) + 3;

    for (let i = 0; i < numBookings; i++) {
      bookingCount++;
      const name = randomFrom(NAMES);
      const email = name.toLowerCase().replace(' ', '.') + '@gmail.com';
      const timeSlot = randomFrom(TIME_SLOTS);
      const cat = randomFrom(CATEGORIES);
      const qty = Math.floor(Math.random() * 4) + 1;
      const total = cat.price * qty;
      const museumId = randomFrom(MUSEUMS);
      const bookingId = `BK${String(bookingCount).padStart(3, '0')}`;

      bookings.push({
        bookingId,
        visitor: name,
        email,
        date,
        timeSlot,
        museumId,
        category: cat.name,
        quantity: qty,
        total,
        status: dayOffset <= 0 ? 'Confirmed' : 'Pending',
        bookedOn: dayOffset <= 0 ? date : dateStr(0),
        paymentId: dayOffset <= 0 ? `pay_${bookingId}_${Date.now()}` : null
      });

      // Track TimeSlot capacity
      const slotKey = `${date}|${timeSlot}`;
      if (!timeSlotMap[slotKey]) {
        timeSlotMap[slotKey] = { date, timeSlot, totalBookings: 0, remainingCapacity: 120, maxCapacity: 120 };
      }
      timeSlotMap[slotKey].totalBookings += qty;
      timeSlotMap[slotKey].remainingCapacity = Math.max(0, timeSlotMap[slotKey].remainingCapacity - qty);

      // Create payment for confirmed bookings
      if (dayOffset <= 0) {
        payments.push({
          paymentId: `pay_${bookingId}_${Date.now() + i}`,
          bookingId,
          amount: total,
          method: randomFrom(['UPI', 'Card', 'Net Banking', 'Wallet']),
          status: 'Success',
          date
        });
      }
    }
  }

  // Insert all data
  await Booking.insertMany(bookings);
  console.log(`Inserted ${bookings.length} bookings`);

  const timeSlots = Object.values(timeSlotMap);
  await TimeSlot.insertMany(timeSlots);
  console.log(`Inserted ${timeSlots.length} time slots`);

  await Payment.insertMany(payments);
  console.log(`Inserted ${payments.length} payments`);

  // Summary
  const todayBookings = bookings.filter(b => b.bookedOn === dateStr(0));
  console.log('\n--- Seed Summary ---');
  console.log(`Total bookings:  ${bookings.length}`);
  console.log(`Today's bookings: ${todayBookings.length}`);
  console.log(`Time slots:      ${timeSlots.length}`);
  console.log(`Payments:        ${payments.length}`);
  console.log(`Total revenue:   Rs.${payments.reduce((s, p) => s + p.amount, 0).toLocaleString()}`);
  console.log('-------------------\n');

  await mongoose.disconnect();
  console.log('Done! You can now refresh the admin dashboard.');
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
