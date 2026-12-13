const managerDashboardService = require("../services/managerDashboardService");
const HTTP_STATUS = require("../constants/statusCodes");

function getAuthManagerId(req) {
  return req.session?.manager?._id || req.session?.manager?.id || null;
}

exports.getDashboardDataApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const data = await managerDashboardService.getFullManagerDashboardData(managerId, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load dashboard data",
    });
  }
};

exports.getBestPerformingTheatersApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const data = await managerDashboardService.getBestPerformingTheaters(managerId, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load best performing theaters",
    });
  }
};

exports.getOccupancyOverviewApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const occupancy = await managerDashboardService.getManagerOccupancyOverview(managerId, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, occupancy });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load occupancy overview",
    });
  }
};

exports.getShowScheduleApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const schedule = await managerDashboardService.getManagerShowSchedule(managerId, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...schedule });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load show schedule",
    });
  }
};

exports.getRecentActivityApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const recentActivity = await managerDashboardService.getManagerRecentActivity(managerId, 10);
    return res.status(HTTP_STATUS.OK).json({ success: true, recentActivity });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to load recent activity",
    });
  }
};

exports.getKycStatusApi = async (req, res) => {
  try {
    const managerId = getAuthManagerId(req);
    if (!managerId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Unauthorized" });
    }
    const kyc = await managerDashboardService.getManagerKycStatus(managerId);
    return res.status(HTTP_STATUS.OK).json({ success: true, kyc });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to load KYC status",
    });
  }
};
