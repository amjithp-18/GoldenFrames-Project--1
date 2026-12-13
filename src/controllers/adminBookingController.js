const adminBookingService = require("../services/adminBookingService");
const HTTP_STATUS = require("../constants/statusCodes");

exports.renderAdminBookings = async (req, res) => {
  try {
    const {
      search = "",
      managerId = "",
      theaterId = "",
      movieId = "",
      bookingStatus = "",
      paymentStatus = "",
      dateFrom = "",
      dateTo = "",
      sort = "newest",
      page = 1,
    } = req.query;

    const data = await adminBookingService.getAdminBookingsData({
      search,
      managerId,
      theaterId,
      movieId,
      bookingStatus,
      paymentStatus,
      dateFrom,
      dateTo,
      sort,
      page,
      limit: 15,
    });

    let effectiveTheaterId = theaterId;
    if (
      managerId &&
      effectiveTheaterId &&
      !data.options.theaters.some((t) => String(t._id) === String(effectiveTheaterId))
    ) {
      effectiveTheaterId = "";
    }

    return res.render("admin/bookings", {
      currentPage: "bookings",
      summary: data.summary,
      bookings: data.bookings,
      pagination: data.pagination,
      options: data.options,
      filters: {
        search,
        managerId,
        theaterId: effectiveTheaterId,
        movieId,
        bookingStatus,
        paymentStatus,
        dateFrom,
        dateTo,
        sort,
      },
      error: null,
    });
  } catch (err) {
    console.error("renderAdminBookings error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("admin/bookings", {
      currentPage: "bookings",
      summary: {
        totalBookings: 0,
        confirmedBookings: 0,
        pendingBookings: 0,
        cancelledBookings: 0,
        totalRevenue: 0,
      },
      bookings: [],
      pagination: {
        currentPage: 1,
        totalPages: 1,
        total: 0,
        limit: 15,
        hasNextPage: false,
        hasPrevPage: false,
      },
      options: { managers: [], theaters: [], movies: [] },
      filters: {},
      error: err.message || "Failed to load bookings",
    });
  }
};

exports.getBookingDetailsApi = async (req, res) => {
  try {
    const booking = await adminBookingService.getAdminBookingById(req.params.bookingId);
    return res.status(HTTP_STATUS.OK).json({ success: true, booking });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch booking details",
    });
  }
};

exports.getTheatersByManagerApi = async (req, res) => {
  try {
    const { managerId = "" } = req.query;
    const theaters = await adminBookingService.getTheatersByManager(managerId);
    return res.status(HTTP_STATUS.OK).json({ success: true, theaters });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch theaters for manager",
    });
  }
};
