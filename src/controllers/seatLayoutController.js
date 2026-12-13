const mongoose = require("mongoose");
const seatLayoutService = require("../services/seatLayoutService");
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


exports.loadSeatLayoutsIndex = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    const { theaters, screens, stats } = await seatLayoutService.getAllTheaterScreenLayouts(managerId);

    if (isAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        theaters,
        screens,
        stats,
      });
    }

    res.render("manager/seat-layouts", {
      currentPage: "seat-layouts",
      theaters,
      screens,
      stats,
      success: req.query.success || null,
      error: req.query.error || null,
    });
  } catch (err) {
    console.error("Error loading seat layouts index:", err);
    if (isAjax) {
      return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: err.message || MESSAGES.SEAT_LAYOUT.LOAD_FAILED,
      });
    }
    res.redirect("/manager/theaters?error=" + encodeURIComponent(err.message || MESSAGES.SEAT_LAYOUT.LOAD_FAILED));
  }
};


exports.loadEditor = async (req, res) => {
  const isAjax = isApiOrAjaxRequest(req);
  const { theaterId, screenId } = req.params;

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      if (isAjax) return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      return res.redirect("/manager/login");
    }

    const { theater, screen, layout: draftLayout, isNew } =
      await seatLayoutService.getOrCreateDraftLayout(theaterId, screenId, managerId);

    const { publishedLayout } = await seatLayoutService.getScreenLayouts(theaterId, screenId, managerId);

    if (isAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        theater,
        screen,
        draftLayout,
        publishedLayout,
        isNew,
      });
    }

    res.render("manager/seat-layout-editor", {
      currentPage: "seat-layouts",
      theater,
      screen,
      draftLayout,
      publishedLayout,
      isNew,
      success: req.query.success || null,
      error: req.query.error || null,
    });
  } catch (err) {
    console.error("Error loading seat layout editor:", err);
    const status = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
    if (isAjax) {
      return res.status(status).json({
        success: false,
        message: err.message || MESSAGES.SEAT_LAYOUT.LOAD_EDITOR_FAILED,
      });
    }
    res.redirect(
      `/manager/theaters/${theaterId}/screens?error=` +
        encodeURIComponent(err.message || MESSAGES.SEAT_LAYOUT.LOAD_EDITOR_FAILED)
    );
  }
};


exports.getLayoutData = async (req, res) => {
  const { theaterId, screenId } = req.params;

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    let { theater, screen, publishedLayout, draftLayout } =
      await seatLayoutService.getScreenLayouts(theaterId, screenId, managerId);

    if (!draftLayout && !publishedLayout) {
      const initResult = await seatLayoutService.getOrCreateDraftLayout(theaterId, screenId, managerId);
      draftLayout = initResult.layout;
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theater: {
        _id: theater._id,
        name: theater.name,
        city: theater.city,
        status: theater.status,
      },
      screen: {
        _id: screen._id,
        name: screen.name,
        screenType: screen.screenType,
        totalRows: screen.totalRows,
        seatsPerRow: screen.seatsPerRow,
        totalSeats: screen.totalSeats,
      },
      publishedLayout,
      draftLayout,
    });
  } catch (err) {
    console.error("Error fetching layout data:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || MESSAGES.SEAT_LAYOUT.FETCH_DATA_FAILED,
    });
  }
};


exports.saveDraft = async (req, res) => {
  const { theaterId, screenId } = req.params;

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const result = await seatLayoutService.saveDraftLayout(theaterId, screenId, managerId, req.body);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      layout: result.layout,
    });
  } catch (err) {
    console.error("Error saving draft layout:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || MESSAGES.SEAT_LAYOUT.SAVE_DRAFT_FAILED,
      validationErrors: err.validationErrors || [],
    });
  }
};

/**
 * Validate and publish layout with version incrementing.
 */
exports.publishLayout = async (req, res) => {
  const { theaterId, screenId } = req.params;

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const result = await seatLayoutService.publishLayout(theaterId, screenId, managerId, req.body);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      layout: result.layout,
    });
  } catch (err) {
    console.error("Error publishing layout:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || MESSAGES.SEAT_LAYOUT.PUBLISH_FAILED,
      validationErrors: err.validationErrors || [],
    });
  }
};


exports.previewLayout = async (req, res) => {
  const { theaterId, screenId } = req.params;
  const { mode = "published" } = req.query; // 'published' | 'draft'

  try {
    const managerId = getManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
    }

    const { theater, screen, publishedLayout, draftLayout } =
      await seatLayoutService.getScreenLayouts(theaterId, screenId, managerId);

    const targetLayout = mode === "draft" ? draftLayout || publishedLayout : publishedLayout || draftLayout;

    if (!targetLayout) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: MESSAGES.SEAT_LAYOUT.NOT_FOUND,
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      mode,
      theater: { _id: theater._id, name: theater.name },
      screen: { _id: screen._id, name: screen.name, screenType: screen.screenType },
      layout: targetLayout,
    });
  } catch (err) {
    console.error("Error previewing layout:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || MESSAGES.SEAT_LAYOUT.PREVIEW_FAILED,
    });
  }
};
