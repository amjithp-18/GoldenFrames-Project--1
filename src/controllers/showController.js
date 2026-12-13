const mongoose = require("mongoose");
const showService = require("../services/showServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

function isApiOrAjaxRequest(req) {
  return (
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (req.headers.accept && req.headers.accept.includes("application/json")) ||
    (req.headers["content-type"] && req.headers["content-type"].includes("application/json"))
  );
}

function getManagerId(req) {
  return (req.session.manager?.id || req.session.manager?._id || req.session.managerId)?.toString();
}


exports.loadShows = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.redirect("/manager/login");
    }

    const { q, theaterId, movieId, status, date, success, error } = req.query;

    const [theaters, movies, shows] = await Promise.all([
      showService.getManagerTheaters(managerId),
      showService.getActiveMovies(),
      showService.getManagerShows(managerId, {
        search: q,
        theaterId,
        movieId,
        status,
        date,
      }),
    ]);

    // Compute stats
    const totalShows = shows.length;
    const scheduledShows = shows.filter((s) => s.status === "scheduled").length;
    const uniqueTheatersWithShows = new Set(shows.map((s) => s.theater?._id?.toString())).size;
    const uniqueMoviesWithShows = new Set(shows.map((s) => s.movie?._id?.toString())).size;

    res.render("manager/shows", {
      shows,
      theaters,
      movies,
      stats: {
        totalShows,
        scheduledShows,
        uniqueTheatersWithShows,
        uniqueMoviesWithShows,
      },
      filters: {
        search: q || "",
        theaterId: theaterId || "",
        movieId: movieId || "",
        status: status || "",
        date: date || "",
      },
      success: success || null,
      error: error || null,
    });
  } catch (err) {
    console.error("Error loading manager shows page:", err);
    res.render("manager/shows", {
      shows: [],
      theaters: [],
      movies: [],
      stats: {
        totalShows: 0,
        scheduledShows: 0,
        uniqueTheatersWithShows: 0,
        uniqueMoviesWithShows: 0,
      },
      filters: {
        search: "",
        theaterId: "",
        movieId: "",
        status: "",
        date: "",
      },
      success: null,
      error: MESSAGES.SHOW.FETCH_FAILED,
    });
  }
};


exports.getShows = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const { q, theaterId, movieId, status, date } = req.query;
    const shows = await showService.getManagerShows(managerId, {
      search: q,
      theaterId,
      movieId,
      status,
      date,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      shows,
      totalShows: shows.length,
    });
  } catch (err) {
    console.error("GET shows error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || MESSAGES.SHOW.FETCH_FAILED,
      shows: [],
    });
  }
};


exports.getShowById = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const { id } = req.params;
    const show = await showService.getShowById(id, managerId);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      show,
    });
  } catch (err) {
    console.error("GET show by id error:", err);
    const status = err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : err.message.includes("not found") ? HTTP_STATUS.NOT_FOUND : HTTP_STATUS.BAD_REQUEST;
    return res.status(status).json({
      success: false,
      message: err.message || MESSAGES.SHOW.DETAILS_FAILED,
    });
  }
};


exports.getMovies = async (req, res) => {
  try {
    const movies = await showService.getActiveMovies();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      movies,
    });
  } catch (err) {
    console.error("GET manager movies error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.MOVIE.FETCH_FAILED,
      movies: [],
    });
  }
};


exports.getTheaters = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const theaters = await showService.getManagerTheaters(managerId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theaters,
    });
  } catch (err) {
    console.error("GET manager theaters error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.THEATER.FETCH_FAILED,
      theaters: [],
    });
  }
};


exports.getScreensByTheater = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const { theaterId } = req.params;
    const screens = await showService.getTheaterScreens(theaterId, managerId);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      screens,
    });
  } catch (err) {
    console.error("GET theater screens error:", err);
    const status = err.message.includes("unauthorized") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST;
    return res.status(status).json({
      success: false,
      message: err.message || MESSAGES.SCREEN.FETCH_FAILED,
      screens: [],
    });
  }
};


exports.createShow = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    const newShow = await showService.createShow(req.body, managerId);

    if (isAjax) {
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: MESSAGES.SHOW.CREATED,
        show: newShow,
      });
    }

    return res.redirect("/manager/shows?success=" + encodeURIComponent(MESSAGES.SHOW.CREATED));
  } catch (err) {
    console.error("Create show error:", err);
    const statusCode = err.statusCode || (err.message.includes("unauthorized") || err.message.includes("does not belong") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST);

    if (isAjax) {
      return res.status(statusCode).json({
        success: false,
        message: err.message || MESSAGES.SHOW.SCHEDULE_FAILED,
      });
    }

    return res.redirect("/manager/shows?error=" + encodeURIComponent(err.message || MESSAGES.SHOW.SCHEDULE_FAILED));
  }
};


exports.updateShow = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    const { id } = req.params;
    const updatedShow = await showService.updateShow(id, req.body, managerId);

    if (isAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: MESSAGES.SHOW.UPDATED,
        show: updatedShow,
      });
    }

    return res.redirect("/manager/shows?success=" + encodeURIComponent(MESSAGES.SHOW.UPDATED));
  } catch (err) {
    console.error("Update show error:", err);
    const statusCode = err.statusCode || (err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : err.message.includes("not found") ? HTTP_STATUS.NOT_FOUND : HTTP_STATUS.BAD_REQUEST);

    if (isAjax) {
      return res.status(statusCode).json({
        success: false,
        message: err.message || MESSAGES.SHOW.UPDATE_FAILED,
      });
    }

    return res.redirect("/manager/shows?error=" + encodeURIComponent(err.message || MESSAGES.SHOW.UPDATE_FAILED));
  }
};

/**
 * GET /manager/shows/api/:id/cancellation-preview
 * Returns show details and affected booking counts before cancellation.
 */
exports.getShowCancellationPreview = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: MESSAGES.AUTH.AUTH_REQUIRED,
      });
    }

    const preview = await showService.getShowCancellationPreview(req.params.id, managerId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ...preview,
    });
  } catch (err) {
    console.error("Show cancellation preview error:", err);
    const statusCode = err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST;
    return res.status(statusCode).json({
      success: false,
      message: err.message || "Unable to load cancellation preview",
    });
  }
};

/**
 * GET /manager/shows/api/:id/refund-summary
 * Returns aggregated refund progress counts for a manager's cancelled show.
 */
exports.getShowRefundSummary = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: MESSAGES.AUTH.AUTH_REQUIRED,
      });
    }

    const show = await showService.getShowById(req.params.id, managerId);
    const summary = await showService.getAggregatedRefundSummaryForShow(show._id);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      showId: show._id,
      showStatus: show.status,
      cancellationReason: show.cancellationReason || "",
      cancellationRequest: {
        status: show.cancellationRequest?.status || "none",
        batchStatus: show.cancellationRequest?.batchStatus || "none",
        rejectionReason: show.cancellationRequest?.rejectionReason || "",
        requestedAt: show.cancellationRequest?.requestedAt || null,
        reviewedAt: show.cancellationRequest?.reviewedAt || null,
      },
      summary,
    });
  } catch (err) {
    console.error("Show refund summary error:", err);
    const statusCode = err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST;
    return res.status(statusCode).json({
      success: false,
      message: err.message || "Unable to load refund summary",
    });
  }
};

/**
 * POST/PATCH /manager/shows/:id/request-cancellation
 * Submit a show cancellation request for Admin approval.
 */
exports.requestShowCancellation = async (req, res) => {
  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: MESSAGES.AUTH.AUTH_REQUIRED,
      });
    }

    const { id } = req.params;
    const cancellationReason = req.body?.cancellationReason || "";
    const result = await showService.requestShowCancellation(id, managerId, cancellationReason);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.alreadyPending
        ? "Show cancellation request is already pending Admin approval."
        : "Show cancellation request submitted for Admin approval.",
      show: result.show,
      summary: result.summary,
    });
  } catch (err) {
    console.error("Request show cancellation error:", err);
    const statusCode =
      err.statusCode ||
      (err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST);
    return res.status(statusCode).json({
      success: false,
      message: err.message || "Failed to submit cancellation request",
    });
  }
};

/**
 * PATCH/POST /api/manager/shows/:id/cancel
 * Direct manager cancellation is blocked (Admin approval required).
 */
exports.cancelShow = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    await showService.cancelShow(req.params.id, managerId);
  } catch (err) {
    const statusCode = err.statusCode || HTTP_STATUS.FORBIDDEN;
    if (isAjax) {
      return res.status(statusCode).json({
        success: false,
        message: err.message || "Managers cannot directly cancel shows.",
      });
    }
    return res.redirect("/manager/shows?error=" + encodeURIComponent(err.message || "Managers cannot directly cancel shows."));
  }
};

/**
 * DELETE/POST /api/manager/shows/:id
 * Soft-delete a show
 */
exports.deleteShow = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    const { id } = req.params;
    const result = await showService.deleteShow(id, managerId);

    if (isAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: MESSAGES.SHOW.DELETED,
        showId: result.showId,
      });
    }

    return res.redirect("/manager/shows?success=" + encodeURIComponent(MESSAGES.SHOW.DELETED));
  } catch (err) {
    console.error("Delete show error:", err);
    const statusCode = err.message.includes("Unauthorized") ? HTTP_STATUS.FORBIDDEN : HTTP_STATUS.BAD_REQUEST;

    if (isAjax) {
      return res.status(statusCode).json({
        success: false,
        message: err.message || MESSAGES.SHOW.DELETE_FAILED,
      });
    }

    return res.redirect("/manager/shows?error=" + encodeURIComponent(err.message || MESSAGES.SHOW.DELETE_FAILED));
  }
};
