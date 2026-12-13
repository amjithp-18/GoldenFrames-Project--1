const Show = require("../models/show");
const SeatLayout = require("../models/seatLayout");
const ShowSeat = require("../models/showSeat");
const MESSAGES = require("../constants/messages");
const HTTP_STATUS = require("../constants/statusCodes");

/**
 * Initialize show-specific seat inventory.
 */
const initializeShowSeats = async (showId) => {
  if (!showId) {
    const err = new Error("Invalid show ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const show = await Show.findOne({
    _id: showId,
    isDeleted: { $ne: true },
  });

  if (!show) {
    const err = new Error(MESSAGES.SHOW?.NOT_FOUND || "Show not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  // Determine pinned layout version or find current published layout
  let layout = null;
  if (show.seatLayout) {
    layout = await SeatLayout.findOne({
      _id: show.seatLayout,
      isDeleted: { $ne: true },
    }).lean();
  }

  if (!layout) {
    layout = await SeatLayout.findOne({
      screen: show.screen,
      theater: show.theater,
      status: "published",
      isDeleted: { $ne: true },
    }).lean();

    // Pin layout version to show
    if (layout) {
      await Show.findByIdAndUpdate(show._id, { seatLayout: layout._id });
      show.seatLayout = layout._id;
    }
  }

  if (!layout) {
    const err = new Error(MESSAGES.SEAT_LAYOUT?.NOT_FOUND || "Seat layout not found for this screen");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  const seats = [];
  for (const row of layout.rows || []) {
    for (const seat of row.seats || []) {
      if (seat.type !== "seat" || !seat.seatId) {
        continue;
      }

      seats.push({
        show: show._id,
        seatId: seat.seatId,
        status: "available",
        holdToken: null,
        holdExpiresAt: null,
        booking: null,
        customer: null,
      });
    }
  }

  if (seats.length === 0) {
    const err = new Error(MESSAGES.SEAT_LAYOUT?.NO_SELLABLE_SEATS || "No sellable seats found in the layout");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  // Idempotent upsert: $setOnInsert ensures existing held or booked seats are NEVER overwritten
  const bulkOps = seats.map((seat) => ({
    updateOne: {
      filter: {
        show: seat.show,
        seatId: seat.seatId,
      },
      update: {
        $setOnInsert: seat,
      },
      upsert: true,
    },
  }));

  const result = await ShowSeat.bulkWrite(bulkOps, { ordered: false });

  return {
    showId: show._id,
    screenId: show.screen,
    layoutId: layout._id,
    layoutVersion: layout.version,
    totalSellableSeats: seats.length,
    newlyCreatedSeats: result.upsertedCount || 0,
    matchedExistingSeats: result.matchedCount || 0,
    message: "Seat inventory initialized successfully",
  };
};

module.exports = {
  initializeShowSeats,
};