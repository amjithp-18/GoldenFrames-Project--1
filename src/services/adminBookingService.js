const mongoose = require("mongoose");
const Booking = require("../models/booking");
const Show = require("../models/show");
const Theater = require("../models/theater");
const Manager = require("../models/manager");
const Movie = require("../models/movies");
const User = require("../models/user");

const VALID_BOOKING_STATUSES = new Set(["confirmed", "pending", "cancelled", "expired"]);
const VALID_PAYMENT_STATUSES = new Set(["completed", "pending", "failed", "refunded"]);
const VALID_SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  amount_desc: { totalAmount: -1, createdAt: -1 },
  amount_asc: { totalAmount: 1, createdAt: -1 },
};

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseValidDate(val, endOfDay = false) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  if (endOfDay) {
    d.setHours(23, 59, 59, 999);
  } else {
    d.setHours(0, 0, 0, 0);
  }
  return d;
}

/**
 * Build validated MongoDB query for admin booking filtering.
 */
async function buildBookingQuery(filters = {}) {
  const {
    search = "",
    managerId = "",
    theaterId = "",
    movieId = "",
    bookingStatus = "",
    paymentStatus = "",
    dateFrom = "",
    dateTo = "",
  } = filters;

  const query = {};

  // Manager & Theater relationship filtering from database
  const hasManager = Boolean(managerId && mongoose.Types.ObjectId.isValid(managerId));
  const hasTheater = Boolean(theaterId && mongoose.Types.ObjectId.isValid(theaterId));

  if (hasManager && hasTheater) {
    const matchingTheater = await Theater.findOne({
      _id: new mongoose.Types.ObjectId(theaterId),
      managerId: new mongoose.Types.ObjectId(managerId),
      isDeleted: { $ne: true },
    })
      .select("_id")
      .lean();
    query.theater = matchingTheater ? matchingTheater._id : { $in: [] };
  } else if (hasTheater) {
    query.theater = new mongoose.Types.ObjectId(theaterId);
  } else if (hasManager) {
    const managerTheaters = await Theater.find({
      managerId: new mongoose.Types.ObjectId(managerId),
      isDeleted: { $ne: true },
    })
      .select("_id")
      .lean();
    query.theater = { $in: managerTheaters.map((t) => t._id) };
  }

  // Movie filter via Show relationship
  if (movieId && mongoose.Types.ObjectId.isValid(movieId)) {
    const shows = await Show.find({
      movie: new mongoose.Types.ObjectId(movieId),
      isDeleted: { $ne: true },
    })
      .select("_id")
      .lean();
    query.show = { $in: shows.map((s) => s._id) };
  }

  // Status filters
  if (bookingStatus && VALID_BOOKING_STATUSES.has(bookingStatus)) {
    query.bookingStatus = bookingStatus;
  }
  if (paymentStatus && VALID_PAYMENT_STATUSES.has(paymentStatus)) {
    query.paymentStatus = paymentStatus;
  }

  // Date range filter (booking createdAt)
  const fromDate = parseValidDate(dateFrom, false);
  const toDate = parseValidDate(dateTo, true);
  if (fromDate || toDate) {
    query.createdAt = {};
    if (fromDate) query.createdAt.$gte = fromDate;
    if (toDate) query.createdAt.$lte = toDate;
  }

  // Search by booking reference, customer name, email, or phone
  const trimmedSearch = String(search || "").trim();
  if (trimmedSearch) {
    const rx = new RegExp(escapeRegex(trimmedSearch), "i");
    const matchedUsers = await User.find({
      $or: [{ name: rx }, { email: rx }, { phone: rx }],
    })
      .select("_id")
      .lean();

    const orClauses = [{ bookingReference: rx }];
    if (matchedUsers.length > 0) {
      orClauses.push({ user: { $in: matchedUsers.map((u) => u._id) } });
    }
    query.$or = orClauses;
  }

  return query;
}

/**
 * Retrieve summary metrics, paginated bookings, and filter dropdown options.
 */
async function getAdminBookingsData(filters = {}) {
  const {
    sort = "newest",
    page = 1,
    limit = 15,
    managerId = "",
  } = filters;

  const query = await buildBookingQuery(filters);
  const sortSpec = VALID_SORTS[sort] || VALID_SORTS.newest;
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));

  const [totalCount, summaryAgg] = await Promise.all([
    Booking.countDocuments(query),
    Booking.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          confirmedBookings: {
            $sum: { $cond: [{ $eq: ["$bookingStatus", "confirmed"] }, 1, 0] },
          },
          pendingBookings: {
            $sum: { $cond: [{ $eq: ["$bookingStatus", "pending"] }, 1, 0] },
          },
          cancelledBookings: {
            $sum: { $cond: [{ $eq: ["$bookingStatus", "cancelled"] }, 1, 0] },
          },
          totalRevenue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "completed"] },
                    { $ne: ["$bookingStatus", "cancelled"] },
                  ],
                },
                "$totalAmount",
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const totalPages = Math.ceil(totalCount / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const theaterFilterQuery = { isDeleted: { $ne: true } };
  if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
    theaterFilterQuery.managerId = new mongoose.Types.ObjectId(managerId);
  }

  const [bookings, managers, theaters, movies] = await Promise.all([
    Booking.find(query)
      .populate("user", "name email phone")
      .populate({
        path: "theater",
        select: "name city address managerId",
        populate: { path: "managerId", select: "name email phone" },
      })
      .populate({
        path: "show",
        select: "showDate startTime endTime movie",
        populate: { path: "movie", select: "title language format poster" },
      })
      .populate("screen", "name screenType")
      .sort(sortSpec)
      .skip((parsedPage - 1) * parsedLimit)
      .limit(parsedLimit)
      .lean(),
    Manager.find({}).select("name email").sort({ name: 1 }).lean(),
    Theater.find(theaterFilterQuery).select("name city managerId").sort({ name: 1 }).lean(),
    Movie.find({ isDeleted: { $ne: true } }).select("title").sort({ title: 1 }).lean(),
  ]);

  const summary = summaryAgg[0] || {
    totalBookings: 0,
    confirmedBookings: 0,
    pendingBookings: 0,
    cancelledBookings: 0,
    totalRevenue: 0,
  };

  return {
    summary,
    bookings,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total: totalCount,
      limit: parsedLimit,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
    options: {
      managers,
      theaters,
      movies,
    },
  };
}

/**
 * Retrieve full booking details by ID for Admin modal.
 */
async function getAdminBookingById(bookingId) {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const err = new Error("Invalid booking ID");
    err.statusCode = 400;
    throw err;
  }

  const booking = await Booking.findById(bookingId)
    .populate("user", "name email phone")
    .populate({
      path: "theater",
      select: "name city address state pincode managerId",
      populate: { path: "managerId", select: "name email phone" },
    })
    .populate({
      path: "show",
      select: "showDate startTime endTime ticketPrice movie",
      populate: { path: "movie", select: "title language duration poster" },
    })
    .populate("screen", "name screenType")
    .lean();

  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    throw err;
  }

  return booking;
}

/**
 * Get theaters assigned to a manager (or all theaters if managerId is empty).
 */
async function getTheatersByManager(managerId = "") {
  const query = { isDeleted: { $ne: true } };
  if (managerId) {
    if (!mongoose.Types.ObjectId.isValid(managerId)) {
      return [];
    }
    query.managerId = new mongoose.Types.ObjectId(managerId);
  }
  return Theater.find(query).select("name city managerId").sort({ name: 1 }).lean();
}

module.exports = {
  getAdminBookingsData,
  getAdminBookingById,
  getTheatersByManager,
};
