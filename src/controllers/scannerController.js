const scannerService = require("../services/scannerService");
const {
  SCANNER_COOKIE_NAME,
  getScannerCookieOptions,
} = require("../middleware/scannerAuth");
const HTTP_STATUS = require("../constants/statusCodes");

// =========================================================================
// MANAGER ENDPOINTS — Scanner Access & Verification History
// =========================================================================

exports.renderScannerAccess = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { theaterId } = req.query;

    const data = await scannerService.getScannerAccessDashboard(
      managerId,
      theaterId
    );

    return res.render("manager/scanner-access", {
      ...data,
      manager: req.session.manager,
      currentPage: "scanner-access",
    });
  } catch (err) {
    console.error("renderScannerAccess error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("manager/scanner-access", {
      theaters: [],
      selectedTheater: null,
      stats: { total: 0, active: 0, expired: 0, revoked: 0 },
      devices: [],
      manager: req.session.manager,
      currentPage: "scanner-access",
      error: err.message || "Failed to load scanner access dashboard",
    });
  }
};

exports.authorizeDeviceApi = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { theaterId, deviceLabel } = req.body;
    const baseUrl = `${req.protocol}://${req.get("host")}`;

    const auth = await scannerService.createDeviceAuthorization(
      managerId,
      theaterId,
      deviceLabel,
      baseUrl
    );

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Authorization QR generated successfully",
      data: auth,
    });
  } catch (err) {
    console.error("authorizeDeviceApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to generate device authorization",
    });
  }
};

exports.getDevicesApi = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { theaterId } = req.query;

    const data = await scannerService.getScannerAccessDashboard(
      managerId,
      theaterId
    );

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      stats: data.stats,
      devices: data.devices,
    });
  } catch (err) {
    console.error("getDevicesApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to retrieve devices",
    });
  }
};

exports.revokeDeviceApi = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { id } = req.params;

    const result = await scannerService.revokeScannerDevice(id, managerId);
    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    console.error("revokeDeviceApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to revoke device",
    });
  }
};

exports.deleteDeviceApi = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { deviceId } = req.params;

    const result = await scannerService.deleteScannerDevice(deviceId, managerId);
    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    console.error("deleteDeviceApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to delete scanner device",
    });
  }
};

exports.renderVerificationHistory = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { theaterId, search, result, dateFrom, dateTo, page } = req.query;

    const data = await scannerService.getVerificationHistory(managerId, {
      theaterId,
      search,
      result,
      dateFrom,
      dateTo,
      page,
      limit: 15,
    });

    return res.render("manager/scanner-history", {
      ...data,
      filters: { theaterId, search, result, dateFrom, dateTo },
      manager: req.session.manager,
      currentPage: "scanner-history",
    });
  } catch (err) {
    console.error("renderVerificationHistory error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("manager/scanner-history", {
      theaters: [],
      logs: [],
      pagination: {
        currentPage: 1,
        totalPages: 1,
        totalLogs: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      filters: {},
      manager: req.session.manager,
      currentPage: "scanner-history",
      error: err.message || "Failed to load verification history",
    });
  }
};

// =========================================================================
// STAFF SCANNER ENDPOINTS — Device Authorization & Ticket Verification
// =========================================================================

exports.renderAuthorizePage = async (req, res) => {
  const existingToken = req.cookies?.[SCANNER_COOKIE_NAME];
  if (existingToken) {
    const auth = await scannerService.validateScannerSession(existingToken);
    if (auth) {
      return res.redirect("/scanner/dashboard");
    }
  }

  return res.render("scanner/authorize", {
    token: req.query.token || "",
    error: null,
  });
};

exports.authorizeDeviceSubmit = async (req, res) => {
  try {
    const { token, deviceName } = req.body;
    const userAgent = req.headers["user-agent"] || "";

    const { rawSessionToken } = await scannerService.authorizeScannerDevice(
      token,
      deviceName,
      userAgent
    );

    res.cookie(
      SCANNER_COOKIE_NAME,
      rawSessionToken,
      getScannerCookieOptions()
    );

    if (
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("application/json"))
    ) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        redirectUrl: "/scanner/dashboard",
      });
    }

    return res.redirect("/scanner/dashboard");
  } catch (err) {
    console.error("authorizeDeviceSubmit error:", err.message);

    if (
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("application/json"))
    ) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || "Device authorization failed",
      });
    }

    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("scanner/authorize", {
      token: req.body?.token || "",
      error: err.message || "Device authorization failed",
    });
  }
};

exports.renderScannerDashboard = async (req, res) => {
  try {
    const theater = req.scannerTheater;
    const session = req.scannerSession;

    const [shows, stats] = await Promise.all([
      scannerService.getTheaterShowsForScanner(theater._id),
      scannerService.getScannerDashboardStats(theater._id, session._id),
    ]);

    return res.render("scanner/dashboard", {
      theater,
      session,
      shows,
      stats,
    });
  } catch (err) {
    console.error("renderScannerDashboard error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("scanner/authorize", {
      token: "",
      error: "Failed to load scanner dashboard. Please try again.",
    });
  }
};

exports.getScannerShowsApi = async (req, res) => {
  try {
    const shows = await scannerService.getTheaterShowsForScanner(
      req.scannerTheater._id
    );
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      shows,
    });
  } catch (err) {
    console.error("getScannerShowsApi error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch theater shows",
    });
  }
};

exports.verifyTicketApi = async (req, res) => {
  try {
    const { token, selectedShowId } = req.body;
    const result = await scannerService.verifyTicket({
      rawToken: token,
      selectedShowId: selectedShowId || null,
      theater: req.scannerTheater,
      session: req.scannerSession,
    });

    return res.status(result.httpStatus || HTTP_STATUS.OK).json({
      success: result.success,
      status: result.status,
      message: result.message,
      ticket: result.ticket || null,
    });
  } catch (err) {
    console.error("verifyTicketApi error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      status: "server_error",
      message: "Verification failed due to a server error",
    });
  }
};

exports.logoutScanner = async (req, res) => {
  try {
    const rawToken = req.cookies?.[SCANNER_COOKIE_NAME];
    await scannerService.logoutScannerSession(rawToken);
    res.clearCookie(SCANNER_COOKIE_NAME, { path: "/scanner" });

    if (
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("application/json"))
    ) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        redirectUrl: "/scanner/authorize",
      });
    }

    return res.redirect("/scanner/authorize");
  } catch (err) {
    console.error("logoutScanner error:", err);
    return res.redirect("/scanner/authorize");
  }
};
