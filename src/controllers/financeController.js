const mongoose = require("mongoose");
const financeService = require("../services/financeService");
const Theater = require("../models/theater");
const Manager = require("../models/manager");
const HTTP_STATUS = require("../constants/statusCodes");



exports.renderAdminFinance = async (req, res) => {
  try {
    const {
      tab = "earnings",
      search = "",
      managerId = "",
      theaterId = "",
      dateFrom = "",
      dateTo = "",
      sort = "available_desc",
      page = 1,
    } = req.query;

    const theaterDropdownQuery = { isDeleted: { $ne: true } };
    let effectiveTheaterId = theaterId;
    if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
      theaterDropdownQuery.managerId = new mongoose.Types.ObjectId(managerId);
    }

    const [overview, theaterEarnings, settlementHistory, reports, allTheaters, allManagers] =
      await Promise.all([
        financeService.getAdminFinanceOverview({ managerId, theaterId: effectiveTheaterId, dateFrom, dateTo }),
        financeService.getAdminTheaterEarnings({
          search,
          managerId,
          theaterId: effectiveTheaterId,
          dateFrom,
          dateTo,
          sort,
          page,
          limit: 10,
        }),
        financeService.getAdminSettlementHistory({ managerId, theaterId: effectiveTheaterId, page: 1, limit: 20 }),
        financeService.getAdminFinancialReports({ managerId, theaterId: effectiveTheaterId, dateFrom, dateTo }),
        Theater.find(theaterDropdownQuery).select("name city managerId").sort({ name: 1 }).lean(),
        Manager.find({}).select("name email").sort({ name: 1 }).lean(),
      ]);

    // If a manager is selected and the passed theaterId does not belong to that manager, reset it
    if (managerId && effectiveTheaterId && !allTheaters.some((t) => String(t._id) === String(effectiveTheaterId))) {
      effectiveTheaterId = "";
    }

    return res.render("admin/finance", {
      currentPage: "finance",
      activeTab: tab,
      overview,
      theaterEarnings: theaterEarnings.theaters,
      pagination: theaterEarnings.pagination,
      settlementHistory: settlementHistory.settlements,
      reports,
      allTheaters,
      allManagers,
      filters: { search, managerId, theaterId: effectiveTheaterId, dateFrom, dateTo, sort },
      error: null,
    });
  } catch (err) {
    console.error("renderAdminFinance error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("admin/finance", {
      currentPage: "finance",
      activeTab: "earnings",
      overview: {
        totalCollectionsPaise: 0,
        totalCommissionPaise: 0,
        pendingEarningsPaise: 0,
        availableForSettlementPaise: 0,
        totalSettledPaise: 0,
        totalRefundsPaise: 0,
      },
      theaterEarnings: [],
      pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
      settlementHistory: [],
      reports: { dailyCollections: [], monthlyCollections: [], recentTransactions: [] },
      allTheaters: [],
      allManagers: [],
      filters: {},
      error: err.message || "Failed to load finance dashboard",
    });
  }
};

exports.getAdminOverviewApi = async (req, res) => {
  try {
    const overview = await financeService.getAdminFinanceOverview(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, overview });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch finance overview",
    });
  }
};

exports.getAdminTheaterEarningsApi = async (req, res) => {
  try {
    const data = await financeService.getAdminTheaterEarnings(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch theater earnings",
    });
  }
};

exports.getTheatersByManagerApi = async (req, res) => {
  try {
    const { managerId = "" } = req.query;
    const query = { isDeleted: { $ne: true } };
    if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
      query.managerId = new mongoose.Types.ObjectId(managerId);
    } else if (managerId) {
      return res.status(HTTP_STATUS.OK).json({ success: true, theaters: [] });
    }
    const theaters = await Theater.find(query).select("name city managerId").sort({ name: 1 }).lean();
    return res.status(HTTP_STATUS.OK).json({ success: true, theaters });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch theaters for manager",
    });
  }
};

exports.getSettlementPreviewApi = async (req, res) => {
  try {
    const { theaterId } = req.params;
    const preview = await financeService.getTheaterSettlementPreview(theaterId);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...preview });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to preview settlement",
    });
  }
};

exports.processSettlementApi = async (req, res) => {
  try {
    const { theaterId, idempotencyKey } = req.body;
    const adminId = req.session?.admin?.id || req.session?.admin?._id || null;

    const result = await financeService.processSimulatedSettlement({
      theaterId,
      adminId,
      idempotencyKey,
    });

    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    console.error("processSettlementApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to process simulated settlement",
    });
  }
};

exports.getSettlementHistoryApi = async (req, res) => {
  try {
    const data = await financeService.getAdminSettlementHistory(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch settlement history",
    });
  }
};

exports.getFinancialReportsApi = async (req, res) => {
  try {
    const data = await financeService.getAdminFinancialReports(req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch financial reports",
    });
  }
};

exports.syncCompletedShowsApi = async (req, res) => {
  try {
    const result = await financeService.syncCompletedShowsAndReleaseEarnings();
    return res.status(HTTP_STATUS.OK).json({ success: true, ...result });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to sync completed shows",
    });
  }
};

// =========================================================================
// THEATER MANAGER EARNINGS & SETTLEMENTS
// =========================================================================

exports.renderManagerEarnings = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const { theaterId = "", page = 1 } = req.query;

    const data = await financeService.getManagerEarningsDashboard(managerId, {
      theaterId,
      page,
      limit: 10,
    });

    return res.render("manager/earnings", {
      ...data,
      manager: req.session.manager,
      currentPage: "earnings",
      error: null,
    });
  } catch (err) {
    console.error("renderManagerEarnings error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("manager/earnings", {
      theaters: [],
      selectedTheater: null,
      overview: {
        totalTicketRevenuePaise: 0,
        totalDiscountsPaise: 0,
        platformCommissionPaise: 0,
        totalTheaterEarningsPaise: 0,
        pendingShowCompletionPaise: 0,
        availableForSettlementPaise: 0,
        totalSettledPaise: 0,
        refundDeductionsPaise: 0,
      },
      earningsHistory: [],
      settlementHistory: [],
      pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
      manager: req.session.manager,
      currentPage: "earnings",
      error: err.message || "Failed to load earnings dashboard",
    });
  }
};

exports.getManagerEarningsApi = async (req, res) => {
  try {
    const managerId = req.session.manager.id;
    const data = await financeService.getManagerEarningsDashboard(managerId, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to fetch manager earnings",
    });
  }
};
