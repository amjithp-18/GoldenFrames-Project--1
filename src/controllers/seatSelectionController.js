const seatSelectionService = require("../services/seatSelectionService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

/**
 * GET /shows/:showId/seats
 * Render user seat selection page with real-time seat inventory.
 */
exports.renderSeatSelectionPage = async (req, res) => {
  const { showId } = req.params;
  const currentUserId = req.session.user?.id || req.user?._id || null;

  try {
    const data = await seatSelectionService.getShowSeatSelectionData(showId, currentUserId);

    return res.render("user/seat-selection", {
      title: `${data.show.movie.title} — Select Seats | GoldenFrames`,
      show: data.show,
      layout: data.layout,
      hasPublishedLayout: data.hasPublishedLayout,
      categories: data.layout?.categories || [],
      user: req.session.user || null,
      error: null,
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderSeatSelectionPage error:", err.message);

    // If show details were loaded before the error (e.g., cancelled or expired show)
    if (err.show) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("user/seat-selection", {
        title: "Show Unavailable | GoldenFrames",
        show: {
          _id: err.show._id,
          formattedDate: seatSelectionService.formatShowDate(err.show.showDate),
          startTime: seatSelectionService.formatTime12h(err.show.startTime),
          endTime: seatSelectionService.formatTime12h(err.show.endTime),
          ticketPrice: err.show.ticketPrice,
          movie: err.show.movie || { title: "Movie", poster: "/images/movie-poster-1.png" },
          theater: err.show.theater || { name: "Cinema Theater" },
          screen: err.show.screen || { name: "Screen" },
        },
        layout: null,
        hasPublishedLayout: false,
        categories: [],
        user: req.session.user || null,
        error: err.code || "SHOW_UNAVAILABLE",
        errorMessage: err.message,
      });
    }

    // Generic error fallback
    return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).render("user/seat-selection", {
      title: "Show Unavailable | GoldenFrames",
      show: null,
      layout: null,
      hasPublishedLayout: false,
      categories: [],
      user: req.session.user || null,
      error: "SHOW_NOT_FOUND",
      errorMessage: err.message || "The requested show could not be found or is unavailable.",
    });
  }
};


exports.getShowSeatDataApi = async (req, res) => {
  const { showId } = req.params;
  const currentUserId = req.session.user?.id || req.user?._id || null;

  try {
    const data = await seatSelectionService.getShowSeatSelectionData(showId, currentUserId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      show: data.show,
      layout: data.layout,
      hasPublishedLayout: data.hasPublishedLayout,
    });
  } catch (err) {
    console.error("getShowSeatDataApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load show seat layout",
      code: err.code || "FETCH_FAILED",
    });
  }
};


exports.validateSeatsApi = async (req, res) => {
  const { showId } = req.params;
  const { seatIds } = req.body;
  const currentUserId = req.session.user?.id || req.user?._id || null;

  try {
    const result = await seatSelectionService.validateSelectedSeats(showId, seatIds, currentUserId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Seats validated successfully",
      ...result,
    });
  } catch (err) {
    console.error("validateSeatsApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Seat validation failed",
    });
  }
};


exports.holdSeatsApi = async (req, res) => {
  const { showId } = req.params;
  const { seatIds } = req.body;
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to reserve seats",
      redirectUrl: `/login?redirect=${encodeURIComponent(`/shows/${showId}/seats`)}`,
    });
  }

  try {
    const result = await seatSelectionService.holdSelectedSeats(showId, seatIds, userId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error("holdSeatsApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to reserve seats",
    });
  }
};


exports.releaseHoldApi = async (req, res) => {
  const { showId } = req.params;
  const { holdToken } = req.body;
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: MESSAGES.COMMON.UNAUTHORIZED || "Please log in to continue",
    });
  }

  try {
    const result = await seatSelectionService.releaseSeatHold(showId, holdToken, userId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Seat reservation released",
      ...result,
    });
  } catch (err) {
    console.error("releaseHoldApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to release hold",
    });
  }
};
