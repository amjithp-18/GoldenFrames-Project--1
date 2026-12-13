const bookingService = require("../services/bookingService");
const seatSelectionService = require("../services/seatSelectionService");
const walletService = require("../services/walletService");
const ticketService = require("../services/ticketService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");
const booking = require("../models/booking");


/**
 * GET /checkout/:bookingId
 * Render customer checkout page with movie info, selected seats, price breakdown, and hold countdown.
 */
exports.renderCheckoutPage = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.redirect(
      `/login?redirect=${encodeURIComponent(`/checkout/${bookingId}`)}`,
    );
  }

  try {
    const booking = await bookingService.getBookingById(bookingId, userId);

    const now = new Date();
    const isHoldExpired =
      booking.bookingStatus === "expired" ||
      (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now);

    const show = booking.show || {};
    const movie = show.movie || {};
    const theater = booking.theater || show.theater || {};
    const screen = booking.screen || show.screen || {};

    const formattedShowDate = show.showDate
      ? seatSelectionService.formatShowDate(show.showDate)
      : "";
    const formattedStartTime = show.startTime
      ? seatSelectionService.formatTime12h(show.startTime)
      : "";
    const formattedEndTime = show.endTime
      ? seatSelectionService.formatTime12h(show.endTime)
      : "";

    const remainingMs = booking.holdExpiresAt
      ? Math.max(0, new Date(booking.holdExpiresAt).getTime() - Date.now())
      : 0;
    const remainingSeconds = Math.floor(remainingMs / 1000);

    let wallet = null;
    try {
      wallet = await walletService.getWalletDetails(userId);
    } catch (wErr) {
      console.error("renderCheckoutPage wallet fetch error:", wErr);
      wallet = { balancePaise: 0, balanceRupees: 0, currency: "INR", isActive: true };
    }

    return res.render("user/checkout", {
      title: `${movie.title || "Movie"} — Checkout | GoldenFrames`,
      booking,
      show,
      movie,
      theater,
      screen,
      formattedShowDate,
      formattedStartTime,
      formattedEndTime,
      remainingSeconds,
      isExpired: isHoldExpired,
      user: req.session.user || null,
      wallet,
      error: null,
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderCheckoutPage error:", err.message);

    return res
      .status(err.statusCode || HTTP_STATUS.NOT_FOUND)
      .render("user/checkout", {
        title: "Checkout Unavailable | GoldenFrames",
        booking: null,
        show: null,
        movie: {},
        theater: {},
        screen: {},
        formattedShowDate: "",
        formattedStartTime: "",
        formattedEndTime: "",
        remainingSeconds: 0,
        isExpired: true,
        user: req.session.user || null,
        wallet: null,
        error: "BOOKING_UNAVAILABLE",
        errorMessage:
          err.message ||
          "The requested booking could not be loaded or is unavailable.",
      });
  }
};

exports.createBookingApi = async (req, res) => {
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to continue",
      redirectUrl: "/login",
    });
  }

  try {
    const result = await bookingService.createBooking(req.body, userId);
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error("createBookingApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to create booking",
    });
  }
};

/**
 * Retrieve booking details for customer checkout or confirmation.
 */
exports.getBookingApi = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message:
        MESSAGES.COMMON.UNAUTHORIZED || "Please log in to view this booking",
    });
  }

  try {
    const booking = await bookingService.getBookingById(bookingId, userId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      booking: booking,
    });
  } catch (err) {
    console.error("getBookingApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: err.message || "Booking not found",
    });
  }
};

/**
 * Confirm booking after server-side payment verification.
 */
exports.confirmPaymentApi = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message:
        MESSAGES.COMMON.UNAUTHORIZED || "Please log in to confirm booking",
    });
  }

  try {
    const result = await bookingService.confirmBookingPayment(
      bookingId,
      req.body,
      userId,
    );
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error("confirmPaymentApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Payment confirmation failed",
    });
  }
};

exports.renderConfirmationPage = async (req, res) => {
  const { bookingId } = req.params;
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.redirect(
      `/login?redirect=${encodeURIComponent(`/booking/confirmation/${bookingId}`)}`,
    );
  }

  try {
    const booking = await bookingService.getBookingById(bookingId, userId);

    const show = booking.show || {};
    const movie = show.movie || {};
    const theater = booking.theater || show.theater || {};
    const screen = booking.screen || show.screen || {};

    const formattedShowDate = show.showDate
      ? seatSelectionService.formatShowDate(show.showDate)
      : "";
    const formattedStartTime = show.startTime
      ? seatSelectionService.formatTime12h(show.startTime)
      : "";
    const formattedEndTime = show.endTime
      ? seatSelectionService.formatTime12h(show.endTime)
      : "";

    const tickets =
      booking.bookingStatus === "confirmed" && booking.paymentStatus === "completed"
        ? await ticketService.getTicketsForBooking(booking._id, userId)
        : [];

    return res.render("user/booking-confirmation", {
      title: `Booking Confirmed — ${booking.bookingReference} | GoldenFrames`,
      booking,
      show,
      movie,
      theater,
      screen,
      tickets,
      formattedShowDate,
      formattedStartTime,
      formattedEndTime,
      user: req.session.user || null,
      error: null,
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderConfirmationPage error:", err.message);

    return res
      .status(err.statusCode || HTTP_STATUS.NOT_FOUND)
      .render("user/booking-confirmation", {
        title: "Booking Not Found | GoldenFrames",
        booking: null,
        show: null,
        movie: {},
        theater: {},
        screen: {},
        tickets: [],
        formattedShowDate: "",
        formattedStartTime: "",
        formattedEndTime: "",
        user: req.session.user || null,
        error: "BOOKING_NOT_FOUND",
        errorMessage:
          err.message ||
          "The requested booking could not be found or you do not have permission to view it.",
      });
  }
};

/**
 * GET /my-bookings
 * Render user's booking history page with tabs, search, filters, and stats.
 */
exports.renderMyBookings = async (req, res) => {
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.redirect(`/login?redirect=${encodeURIComponent("/my-bookings")}`);
  }

  try {
    const {
      tab = "all",
      search = "",
      status = "",
      paymentStatus = "",
      dateFrom = "",
      dateTo = "",
      sort = "newest",
      page = 1,
      limit = 10,
    } = req.query;

    const [bookingsResult, stats] = await Promise.all([
      bookingService.getUserBookings(userId, {
        tab,
        search,
        status,
        paymentStatus,
        dateFrom,
        dateTo,
        sort,
        page,
        limit,
      }),
      bookingService.getBookingStatistics(userId),
    ]);

    return res.render("user/my-bookings", {
      title: "My Bookings | GoldenFrames",
      bookings: bookingsResult.bookings,
      pagination: bookingsResult.pagination,
      stats,
      currentTab: tab || "all",
      filters: {
        search,
        status,
        paymentStatus,
        dateFrom,
        dateTo,
        sort,
      },
      user: req.session.user || null,
      error: null,
    });
  } catch (err) {
    console.error("renderMyBookings error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("user/my-bookings", {
      title: "My Bookings | GoldenFrames",
      bookings: [],
      pagination: {
        currentPage: 1,
        totalPages: 1,
        totalBookings: 0,
        limit: 10,
        hasNextPage: false,
        hasPrevPage: false,
      },
      stats: {
        totalCount: 0,
        upcomingCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        failedCount: 0,
      },
      currentTab: "all",
      filters: {},
      user: req.session.user || null,
      error: err.message || "Failed to load bookings",
    });
  }
};

/**
 * GET /api/my-bookings
 * Return paginated bookings JSON for AJAX tab switching and live search.
 */
exports.getMyBookingsApi = async (req, res) => {
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to continue",
      redirectUrl: "/login",
    });
  }

  try {
    const [bookingsResult, stats] = await Promise.all([
      bookingService.getUserBookings(userId, req.query),
      bookingService.getBookingStatistics(userId),
    ]);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      bookings: bookingsResult.bookings,
      pagination: bookingsResult.pagination,
      stats,
    });
  } catch (err) {
    console.error("getMyBookingsApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to retrieve bookings",
    });
  }
};

/**
 * GET /my-bookings/:bookingId
 * Render individual booking details and digital ticket page.
 */
exports.renderBookingDetails = async (req, res) => {
  const { bookingId } = req.params;
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.redirect(
      `/login?redirect=${encodeURIComponent(`/my-bookings/${bookingId}`)}`
    );
  }

  try {
    const details = await bookingService.getBookingDetails(bookingId, userId);

    return res.render("user/booking-details", {
      title: `Booking — ${details.booking.bookingReference} | GoldenFrames`,
      ...details,
      user: req.session.user || null,
      error: null,
      errorMessage: null,
      autoPrint: req.query.print === "true",
    });
  } catch (err) {
    console.error("renderBookingDetails error:", err.message);
    return res
      .status(err.statusCode || HTTP_STATUS.NOT_FOUND)
      .render("user/booking-details", {
        title: "Booking Not Found | GoldenFrames",
        booking: null,
        classification: null,
        show: {},
        movie: {},
        theater: {},
        screen: {},
        tickets: [],
        cancellationPolicy: null,
        formattedBookingDate: "",
        formattedShowDate: "",
        formattedStartTime: "",
        formattedEndTime: "",
        user: req.session.user || null,
        error: "BOOKING_NOT_FOUND",
        errorMessage:
          err.message ||
          "The requested booking could not be found or you do not have permission to view it.",
        autoPrint: false,
      });
  }
};

/**
 * GET /api/my-bookings/:bookingId
 * JSON endpoint for booking details.
 */
exports.getBookingDetailsApi = async (req, res) => {
  const { bookingId } = req.params;
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to continue",
    });
  }

  try {
    const details = await bookingService.getBookingDetails(bookingId, userId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ...details,
    });
  } catch (err) {
    console.error("getBookingDetailsApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: err.message || "Booking not found",
    });
  }
};

/**
 * POST /api/my-bookings/:bookingId/cancel
 * Cancel a booking, release seats, and refund to GoldenFrames Wallet.
 */
exports.cancelBookingApi = async (req, res) => {
  const { bookingId } = req.params;
  const userId =
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to cancel booking",
    });
  }

  try {
    const result = await bookingService.cancelBooking(
      bookingId,
      userId,
      req.body?.reason
    );
    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    console.error("cancelBookingApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to cancel booking",
    });
  }
};



