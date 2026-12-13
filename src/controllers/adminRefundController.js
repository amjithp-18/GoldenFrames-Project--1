const adminRefundService = require("../services/adminRefundService");
const HTTP_STATUS = require("../constants/statusCodes");

function getAuthAdminId(req) {
  return req.session?.admin?._id || req.session?.admin?.id || req.admin?._id || null;
}

function extractRefundFilters(query = {}) {
  return {
    search: query.search || "",
    status: query.status || "",
    paymentMethod: query.paymentMethod || "",
    theaterId: query.theaterId || "",
    dateFrom: query.dateFrom || "",
    dateTo: query.dateTo || "",
    sortBy: query.sortBy || "requestedAt",
    sortOrder: query.sortOrder || "desc",
    page: query.page || 1,
    limit: query.limit || 15,
  };
}

exports.renderRefundsPage = async (req, res) => {
  try {
    const filters = extractRefundFilters(req.query);
    const [data, showCancellationRequests] = await Promise.all([
      adminRefundService.getAdminRefundsData(filters),
      adminRefundService.getShowCancellationRequests(),
    ]);

    return res.render("admin/refunds", {
      title: "Refund Management — GoldenFrames Admin",
      currentPage: "refunds",
      summary: data.summary,
      refunds: data.refunds,
      showCancellationRequests,
      pagination: data.pagination,
      options: data.options,
      filters,
      error: null,
    });
  } catch (err) {
    console.error("renderRefundsPage error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("admin/refunds", {
      title: "Refund Management — GoldenFrames Admin",
      currentPage: "refunds",
      showCancellationRequests: [],
      summary: {
        totalRequests: 0,
        pendingCount: 0,
        approvedCount: 0,
        completedCount: 0,
        rejectedCount: 0,
        totalRefundedPaise: 0,
      },
      refunds: [],
      pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
      options: { theaters: [] },
      filters: extractRefundFilters(req.query),
      error: err.message || "Failed to load refunds",
    });
  }
};

exports.getRefundsDataApi = async (req, res) => {
  try {
    const filters = extractRefundFilters(req.query);
    const data = await adminRefundService.getAdminRefundsData(filters);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to fetch refund records",
    });
  }
};

exports.getRefundDetailsApi = async (req, res) => {
  try {
    const refund = await adminRefundService.getRefundDetails(req.params.refundId);
    return res.status(HTTP_STATUS.OK).json({ success: true, refund });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: err.message || "Refund record not found",
    });
  }
};

exports.approveRefundApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const refund = await adminRefundService.approveRefund(
      req.params.refundId,
      adminId,
      req.body?.remarks || ""
    );
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Refund ${refund.refundReference} approved.`,
      refund,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to approve refund",
    });
  }
};

exports.rejectRefundApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const refund = await adminRefundService.rejectRefund(
      req.params.refundId,
      adminId,
      req.body?.rejectionReason || ""
    );
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Refund ${refund.refundReference} rejected.`,
      refund,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to reject refund",
    });
  }
};

exports.processRefundApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const refund = await adminRefundService.processRefund(req.params.refundId, adminId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Refund ${refund.refundReference} processed successfully.`,
      refund,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to process refund",
    });
  }
};

exports.handleRefundWebhookApi = async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const result = await adminRefundService.handleRazorpayRefundWebhook(req.body, signature);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...result });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Refund webhook error",
    });
  }
};

exports.getShowCancellationRequestsApi = async (req, res) => {
  try {
    const requests = await adminRefundService.getShowCancellationRequests();
    return res.status(HTTP_STATUS.OK).json({ success: true, requests });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to load show cancellation requests",
    });
  }
};

exports.approveShowCancellationApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const result = await adminRefundService.approveShowCancellationRequest(req.params.showId, adminId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Show cancellation approved and refunds automatically processed.",
      ...result,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to approve show cancellation request",
    });
  }
};

exports.rejectShowCancellationApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const show = await adminRefundService.rejectShowCancellationRequest(
      req.params.showId,
      adminId,
      req.body?.rejectionReason || ""
    );
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Show cancellation request rejected. Show restored to scheduled.",
      show,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to reject show cancellation request",
    });
  }
};

exports.retryFailedShowRefundsApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const result = await adminRefundService.retryFailedShowRefunds(req.params.showId, adminId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Retried ${result.retried} failed refund(s): ${result.completed} completed, ${result.processing} processing, ${result.failed} failed.`,
      ...result,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to retry failed refunds",
    });
  }
};
