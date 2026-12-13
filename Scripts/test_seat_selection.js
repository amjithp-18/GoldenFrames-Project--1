const mongoose = require('mongoose');
require('dotenv').config();
const seatSelectionService = require('../src/services/seatSelectionService');

async function runTests() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('=== Running Seat Selection Tests ===');

  const upcomingShowId = '6adcd5b0e4a960c21a8ece5c';
  const expiredShowId = '6adb60dc299264d9e30dc60c';

  // Test 1: Fetch seat selection data for upcoming show with published layout
  console.log('\n--- Test 1: Active Show with Published Layout ---');
  try {
    const data = await seatSelectionService.getShowSeatSelectionData(upcomingShowId);
    console.log('Success! Show loaded:');
    console.log('  Movie:', data.show.movie.title);
    console.log('  Theater:', data.show.theater.name);
    console.log('  Screen:', data.show.screen.name, `(${data.show.screen.screenType})`);
    console.log('  Date:', data.show.formattedDate, 'at', data.show.startTime);
    console.log('  Has published layout:', data.hasPublishedLayout);
    console.log('  Layout name:', data.layout.name);
    console.log('  Total rows:', data.layout.rows.length);
    console.log('  Active sellable seats:', data.layout.activeSeats);
    console.log('  Categories:', data.layout.categories);

    const sampleRow = data.layout.rows[0];
    console.log(`  Row ${sampleRow.rowLabel} seat count:`, sampleRow.seatCount);
    console.log('  First 3 cells in row A:');
    sampleRow.seats.slice(0, 3).forEach(s => {
      console.log(`    col ${s.colIndex}: type=${s.type}, seatId=${s.seatId}, category=${s.category}, price=₹${s.price}`);
    });
  } catch (err) {
    console.error('Test 1 failed:', err);
  }

  // Test 2: Server-side validation of selected seats
  console.log('\n--- Test 2: Server-side Seat Validation ---');
  try {
    const valResult = await seatSelectionService.validateSelectedSeats(upcomingShowId, ['A-1', 'A-2', 'B-1']);
    console.log('Validation passed:');
    console.log('  Seat count:', valResult.seatCount);
    console.log('  Seats:', valResult.seats);
    console.log('  Subtotal: ₹', valResult.subtotal);
  } catch (err) {
    console.error('Test 2 failed:', err);
  }

  // Test 3: Rejection of invalid seat ID
  console.log('\n--- Test 3: Rejection of Invalid Seat ID ---');
  try {
    await seatSelectionService.validateSelectedSeats(upcomingShowId, ['Z-999']);
    console.error('Test 3 failed: should have rejected nonexistent seat');
  } catch (err) {
    console.log('Correctly rejected nonexistent seat:', err.message);
  }

  // Test 4: Expired show handling
  console.log('\n--- Test 4: Expired Show Handling ---');
  try {
    await seatSelectionService.getShowSeatSelectionData(expiredShowId);
    console.error('Test 4 failed: should have rejected expired show');
  } catch (err) {
    console.log('Correctly handled expired show:', err.message, `(code: ${err.code})`);
  }

  await mongoose.disconnect();
  console.log('\n=== All Tests Completed ===');
}

runTests().catch(console.error);
