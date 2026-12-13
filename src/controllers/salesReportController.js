const salesReportService = require("../services/salesReportService");
const salesExportService = require("../services/salesExportService");
const HTTP_STATUS = require("../constants/statusCodes");

function extractReportFilters(query = {}) {
  return {
    period: query.period || "monthly",
    startDate: query.startDate || "",
    endDate: query.endDate || "",
    search: query.search || "",
    movieId: query.movieId || "",
    theaterId: query.theaterId || "",
    paymentMethod: query.paymentMethod || "",
    sortBy: query.sortBy || "date",
    sortOrder: query.sortOrder || "desc",
    page: query.page || 1,
    limit: query.limit || 15,
  };
}

exports.renderSalesReports = async (req, res) => {
  try {
    const filters = extractReportFilters(req.query);
    const [reportData, options] = await Promise.all([
      salesReportService.getSalesReportData(filters, { paginate: true }),
      salesReportService.getSalesFilterOptions(),
    ]);

    return res.render("admin/reports/sales", {
      title: "Sales Reports — GoldenFrames Admin",
      currentPage: "reports",
      reportData,
      options,
      filters: {
        ...filters,
        startDate: reportData.dateRange.startDate,
        endDate: reportData.dateRange.endDate,
        period: reportData.dateRange.period,
      },
      error: null,
    });
  } catch (err) {
    console.error("renderSalesReports error:", err);
    const options = await salesReportService.getSalesFilterOptions().catch(() => ({ movies: [], theaters: [] }));
    const fallbackRange = salesReportService.resolveDateRange({ period: "monthly" });
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("admin/reports/sales", {
      title: "Sales Reports — GoldenFrames Admin",
      currentPage: "reports",
      reportData: {
        dateRange: fallbackRange,
        summary: {
          totalSalesCount: 0,
          grossOrderPaise: 0,
          totalDiscountsPaise: 0,
          couponDiscountsPaise: 0,
          promotionalDiscountsPaise: 0,
          netSalesPaise: 0,
          convenienceFeesPaise: 0,
          totalCustomerCollectionsPaise: 0,
          averageOrderValuePaise: 0,
          discountPercentOfGross: 0,
          totalRefundsPaise: 0,
          refundCount: 0,
        },
        trend: [],
        records: [],
        pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
      },
      options,
      filters: extractReportFilters(req.query),
      error: err.message || "Failed to load sales report",
    });
  }
};

exports.getSalesReportDataApi = async (req, res) => {
  try {
    const filters = extractReportFilters(req.query);
    const reportData = await salesReportService.getSalesReportData(filters, { paginate: true });
    return res.status(HTTP_STATUS.OK).json({ success: true, ...reportData });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to fetch sales report data",
    });
  }
};

exports.exportSalesPdf = async (req, res) => {
  try {
    const filters = extractReportFilters(req.query);
    const reportData = await salesReportService.getSalesReportData(filters, { paginate: false });
    const pdfBuffer = await salesExportService.generateSalesPdfBuffer(reportData);

    const filename = `GoldenFrames-Sales-Report-${reportData.dateRange.startDate}-to-${reportData.dateRange.endDate}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.status(HTTP_STATUS.OK).send(pdfBuffer);
  } catch (err) {
    console.error("exportSalesPdf error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to export PDF sales report",
    });
  }
};

exports.exportSalesExcel = async (req, res) => {
  try {
    const filters = extractReportFilters(req.query);
    const reportData = await salesReportService.getSalesReportData(filters, { paginate: false });
    const xlsxBuffer = await salesExportService.generateSalesExcelBuffer(reportData);

    const filename = `GoldenFrames-Sales-Report-${reportData.dateRange.startDate}-to-${reportData.dateRange.endDate}.xlsx`;
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.status(HTTP_STATUS.OK).send(Buffer.from(xlsxBuffer));
  } catch (err) {
    console.error("exportSalesExcel error:", err);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to export Excel sales report",
    });
  }
};
