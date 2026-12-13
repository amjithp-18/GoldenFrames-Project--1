const adminDashboardService = require("../services/adminDashboardService");
const HTTP_STATUS = require("../constants/statusCodes");

exports.getDashboardDataApi = async (req, res) => {
  try {
    const data = await adminDashboardService.getFullAdminDashboardData(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load admin dashboard data",
    });
  }
};

exports.getRevenueOverviewApi = async (req, res) => {
  try {
    const data = await adminDashboardService.getAdminRevenueOverview(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load revenue overview",
    });
  }
};

exports.getUserGrowthApi = async (req, res) => {
  try {
    const userGrowth = await adminDashboardService.getAdminUserGrowth();
    return res.status(HTTP_STATUS.OK).json({ success: true, userGrowth });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to load user growth",
    });
  }
};

exports.getRecentActivityApi = async (req, res) => {
  try {
    const recentActivity = await adminDashboardService.getAdminRecentActivity(10);
    return res.status(HTTP_STATUS.OK).json({ success: true, recentActivity });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to load recent activity",
    });
  }
};

exports.getActivePromotionsApi = async (req, res) => {
  try {
    const activePromotions = await adminDashboardService.getAdminActivePromotions(6);
    return res.status(HTTP_STATUS.OK).json({ success: true, activePromotions });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to load active promotions",
    });
  }
};
