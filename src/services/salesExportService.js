const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");
const { toRupees, IST_TZ } = require("./salesReportService");

function fmtInr(paise) {
  return (
    "Rs. " +
    toRupees(paise).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function fmtDateIst(d) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", {
    timeZone: IST_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtShortDateIst(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-IN", {
    timeZone: IST_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Generate multi-page PDF Sales Report buffer.
 */
function generateSalesPdfBuffer(reportData) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 30,
      bufferPages: true,
    });

    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { dateRange, summary, trend, records } = reportData;
    const pageWidth = doc.page.width - 60;
    const generatedAt = fmtDateIst(new Date()) + " IST";

    // Header Banner
    doc.rect(30, 28, pageWidth, 56).fill("#10141f");
    doc.fillColor("#f2b544").fontSize(15).font("Helvetica-Bold").text("GOLDENFRAMES CINEMAS", 44, 38);
    doc.fillColor("#ffffff").fontSize(11).font("Helvetica-Bold").text("Sales Report", 44, 58);
    doc
      .fillColor("#cbd5e1")
      .fontSize(8.5)
      .font("Helvetica")
      .text(`Period: ${dateRange.periodLabel}`, 300, 42, { align: "right", width: pageWidth - 314 })
      .text(`Generated: ${generatedAt}`, 300, 56, { align: "right", width: pageWidth - 314 });

    let y = 98;

    // Summary Cards (2 rows x 3 cols)
    const cards = [
      { label: "Total Sales", val: `${summary.totalSalesCount} Bookings` },
      { label: "Gross Order Amount", val: fmtInr(summary.grossOrderPaise) },
      { label: "Total Discounts", val: fmtInr(summary.totalDiscountsPaise) },
      { label: "Net Sales Amount", val: fmtInr(summary.netSalesPaise) },
      { label: "Total Customer Collections", val: fmtInr(summary.totalCustomerCollectionsPaise) },
      { label: "Average Order Value", val: fmtInr(summary.averageOrderValuePaise) },
    ];

    const colW = (pageWidth - 20) / 3;
    cards.forEach((c, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = 30 + col * (colW + 10);
      const cy = y + row * 44;
      doc.roundedRect(cx, cy, colW, 38, 6).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.fillColor("#64748b").fontSize(7.5).font("Helvetica").text(c.label.toUpperCase(), cx + 10, cy + 7);
      doc.fillColor("#10141f").fontSize(11).font("Helvetica-Bold").text(c.val, cx + 10, cy + 19);
    });

    y += 98;

    // Discount Analysis & Refunds Note
    doc.roundedRect(30, y, pageWidth, 42, 6).fillAndStroke("#fffbeb", "#fde68a");
    doc
      .fillColor("#78350f")
      .fontSize(8.5)
      .font("Helvetica-Bold")
      .text("Discount & Refund Summary:", 42, y + 8);
    doc
      .fillColor("#1b1e27")
      .fontSize(8)
      .font("Helvetica")
      .text(
        `Coupon Discounts: ${fmtInr(summary.couponDiscountsPaise)}   |   Promotional Discounts: ${fmtInr(summary.promotionalDiscountsPaise)}   |   Total Discounts: ${fmtInr(summary.totalDiscountsPaise)} (${summary.discountPercentOfGross}% of Gross)   |   Refunds (Reported Separately): ${fmtInr(summary.totalRefundsPaise)} (${summary.refundCount})`,
        42,
        y + 22
      );

    y += 54;

    // Sales Trend Summary (top 8 buckets if available)
    if (trend && trend.length > 0) {
      doc.fillColor("#10141f").fontSize(10).font("Helvetica-Bold").text("Sales Trend Summary", 30, y);
      y += 14;
      const trendPreview = trend.slice(0, 12);
      const tCols = [140, 90, 140];
      doc.rect(30, y, 370, 18).fill("#10141f");
      doc.fillColor("#ffffff").fontSize(7.5).font("Helvetica-Bold");
      doc.text("Period", 36, y + 5, { width: tCols[0] });
      doc.text("Orders", 176, y + 5, { width: tCols[1], align: "right" });
      doc.text("Net Sales (INR)", 266, y + 5, { width: tCols[2] - 10, align: "right" });
      y += 18;

      trendPreview.forEach((t, i) => {
        if (y > doc.page.height - 60) {
          doc.addPage();
          y = 32;
        }
        doc.rect(30, y, 370, 16).fill(i % 2 === 0 ? "#ffffff" : "#f8fafc");
        doc.fillColor("#1b1e27").fontSize(7.5).font("Helvetica");
        doc.text(t.label, 36, y + 4, { width: tCols[0] });
        doc.text(String(t.orderCount), 176, y + 4, { width: tCols[1], align: "right" });
        doc.text(
          "Rs. " + Number(t.netSalesRupees || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          266,
          y + 4,
          { width: tCols[2] - 10, align: "right" }
        );
        y += 16;
      });
      y += 14;
    }

    // Detailed Sales Table
    if (y > doc.page.height - 90) {
      doc.addPage();
      y = 32;
    }

    doc.fillColor("#10141f").fontSize(10).font("Helvetica-Bold").text(`Detailed Sales Records (${records.length})`, 30, y);
    y += 16;

    const cols = [
      { key: "date", label: "Date", w: 62 },
      { key: "ref", label: "Booking Ref", w: 72 },
      { key: "cust", label: "Customer", w: 72 },
      { key: "movie", label: "Movie", w: 78 },
      { key: "theater", label: "Theater", w: 76 },
      { key: "seats", label: "Seats", w: 32, align: "right" },
      { key: "gross", label: "Gross", w: 60, align: "right" },
      { key: "coupon", label: "Coupon", w: 54 },
      { key: "disc", label: "Discount", w: 56, align: "right" },
      { key: "net", label: "Net Sales", w: 60, align: "right" },
      { key: "fee", label: "Conv Fee", w: 50, align: "right" },
      { key: "paid", label: "Paid", w: 60, align: "right" },
      { key: "method", label: "Method", w: 50 },
    ];

    function drawTableHeader(atY) {
      doc.rect(30, atY, pageWidth, 20).fill("#10141f");
      doc.fillColor("#ffffff").fontSize(7).font("Helvetica-Bold");
      let x = 34;
      cols.forEach((c) => {
        doc.text(c.label, x, atY + 6, { width: c.w - 4, align: c.align || "left", ellipsis: true });
        x += c.w;
      });
      return atY + 20;
    }

    y = drawTableHeader(y);

    if (records.length === 0) {
      doc.rect(30, y, pageWidth, 24).fill("#f8fafc");
      doc.fillColor("#64748b").fontSize(8).font("Helvetica").text("No matching sales records for this period.", 34, y + 7);
      y += 24;
    } else {
      records.forEach((r, idx) => {
        if (y > doc.page.height - 52) {
          doc.addPage();
          y = drawTableHeader(32);
        }
        doc.rect(30, y, pageWidth, 18).fill(idx % 2 === 0 ? "#ffffff" : "#f8fafc");
        doc.fillColor("#1b1e27").fontSize(6.8).font("Helvetica");

        const rowVals = {
          date: fmtShortDateIst(r.salesDate),
          ref: r.bookingReference || "—",
          cust: r.customerName || "—",
          movie: r.movieTitle || "—",
          theater: r.theaterName || "—",
          seats: String(r.seatCount || 0),
          gross: toRupees(r.grossPaise).toFixed(2),
          coupon: r.couponCode || "—",
          disc: toRupees(r.discountPaise).toFixed(2),
          net: toRupees(r.netSalesPaise).toFixed(2),
          fee: toRupees(r.convFeePaise).toFixed(2),
          paid: toRupees(r.customerPaidPaise).toFixed(2),
          method: r.paymentMethod || "—",
        };

        let x = 34;
        cols.forEach((c) => {
          doc.text(rowVals[c.key], x, y + 5, {
            width: c.w - 4,
            align: c.align || "left",
            lineBreak: false,
            ellipsis: true,
          });
          x += c.w;
        });
        y += 18;
      });

      // Totals Row
      if (y > doc.page.height - 52) {
        doc.addPage();
        y = 32;
      }
      const totalSeats = records.reduce((acc, r) => acc + Number(r.seatCount || 0), 0);
      doc.rect(30, y, pageWidth, 20).fill("#fef3c7");
      doc.fillColor("#10141f").fontSize(7.2).font("Helvetica-Bold");
      const totVals = {
        date: "TOTALS",
        ref: `${records.length} orders`,
        cust: "",
        movie: "",
        theater: "",
        seats: String(totalSeats),
        gross: toRupees(summary.grossOrderPaise).toFixed(2),
        coupon: "",
        disc: toRupees(summary.totalDiscountsPaise).toFixed(2),
        net: toRupees(summary.netSalesPaise).toFixed(2),
        fee: toRupees(summary.convenienceFeesPaise).toFixed(2),
        paid: toRupees(summary.totalCustomerCollectionsPaise).toFixed(2),
        method: "",
      };
      let x = 34;
      cols.forEach((c) => {
        doc.text(totVals[c.key], x, y + 6, { width: c.w - 4, align: c.align || "left", lineBreak: false });
        x += c.w;
      });
    }

    // Page numbers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor("#64748b")
        .fontSize(7.5)
        .font("Helvetica")
        .text(`Page ${i + 1} of ${range.count}`, 30, doc.page.height - 24, {
          width: pageWidth,
          align: "right",
        });
    }

    doc.end();
  });
}

/**
 * Generate multi-sheet .xlsx Excel workbook buffer.
 */
async function generateSalesExcelBuffer(reportData) {
  const { dateRange, summary, records } = reportData;
  const wb = new ExcelJS.Workbook();
  wb.creator = "GoldenFrames Admin";
  wb.created = new Date();

  const inrFmt = "₹#,##0.00";
  const dateFmt = "dd-mmm-yyyy hh:mm";

  // ── Sheet 1: Sales Summary ──
  const wsSummary = wb.addWorksheet("Sales Summary", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsSummary.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Value", key: "value", width: 28 },
  ];
  wsSummary.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  wsSummary.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10141F" } };

  const summaryRows = [
    { metric: "Reporting Period", value: dateRange.periodLabel },
    { metric: "Generated At (IST)", value: fmtDateIst(new Date()) },
    { metric: "Total Sales (Confirmed Bookings)", value: summary.totalSalesCount },
    { metric: "Gross Order Amount (INR)", value: toRupees(summary.grossOrderPaise), isCurrency: true },
    { metric: "Total Discounts (INR)", value: toRupees(summary.totalDiscountsPaise), isCurrency: true },
    { metric: "Net Sales Amount (INR)", value: toRupees(summary.netSalesPaise), isCurrency: true },
    { metric: "Convenience Fees (INR)", value: toRupees(summary.convenienceFeesPaise), isCurrency: true },
    { metric: "Total Customer Collections (INR)", value: toRupees(summary.totalCustomerCollectionsPaise), isCurrency: true },
    { metric: "Average Order Value (INR)", value: toRupees(summary.averageOrderValuePaise), isCurrency: true },
    { metric: "Coupon Discounts (INR)", value: toRupees(summary.couponDiscountsPaise), isCurrency: true },
    { metric: "Other Promotional Discounts (INR)", value: toRupees(summary.promotionalDiscountsPaise), isCurrency: true },
    { metric: "Discount % of Gross", value: `${summary.discountPercentOfGross}%` },
    { metric: "Refunds (Reported Separately, INR)", value: toRupees(summary.totalRefundsPaise), isCurrency: true },
  ];

  summaryRows.forEach((sr) => {
    const row = wsSummary.addRow({ metric: sr.metric, value: sr.value });
    if (sr.isCurrency) {
      row.getCell("value").numFmt = inrFmt;
    }
  });

  // ── Sheet 2: Detailed Sales ──
  const wsDetail = wb.addWorksheet("Detailed Sales", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsDetail.columns = [
    { header: "Date", key: "date", width: 20 },
    { header: "Booking Reference", key: "bookingReference", width: 20 },
    { header: "Customer", key: "customerName", width: 22 },
    { header: "Movie", key: "movieTitle", width: 24 },
    { header: "Theater", key: "theaterName", width: 24 },
    { header: "Seat Count", key: "seatCount", width: 12 },
    { header: "Gross Order Amount", key: "gross", width: 18 },
    { header: "Coupon Code", key: "couponCode", width: 16 },
    { header: "Discount", key: "discount", width: 16 },
    { header: "Net Sales Amount", key: "netSales", width: 18 },
    { header: "Convenience Fee", key: "convFee", width: 16 },
    { header: "Customer Paid", key: "customerPaid", width: 18 },
    { header: "Payment Method", key: "paymentMethod", width: 16 },
    { header: "Booking Status", key: "bookingStatus", width: 16 },
    { header: "Payment Status", key: "paymentStatus", width: 16 },
  ];
  wsDetail.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  wsDetail.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10141F" } };
  wsDetail.autoFilter = "A1:O1";

  records.forEach((r) => {
    const row = wsDetail.addRow({
      date: r.salesDate ? new Date(r.salesDate) : null,
      bookingReference: r.bookingReference,
      customerName: r.customerName,
      movieTitle: r.movieTitle,
      theaterName: r.theaterName,
      seatCount: Number(r.seatCount || 0),
      gross: toRupees(r.grossPaise),
      couponCode: r.couponCode || "—",
      discount: toRupees(r.discountPaise),
      netSales: toRupees(r.netSalesPaise),
      convFee: toRupees(r.convFeePaise),
      customerPaid: toRupees(r.customerPaidPaise),
      paymentMethod: r.paymentMethod || "—",
      bookingStatus: r.bookingStatus,
      paymentStatus: r.paymentStatus,
    });
    row.getCell("date").numFmt = dateFmt;
    ["gross", "discount", "netSales", "convFee", "customerPaid"].forEach((k) => {
      row.getCell(k).numFmt = inrFmt;
    });
  });

  if (records.length > 0) {
    const totRow = wsDetail.addRow({
      date: "TOTALS",
      bookingReference: `${records.length} Orders`,
      seatCount: records.reduce((s, r) => s + Number(r.seatCount || 0), 0),
      gross: toRupees(summary.grossOrderPaise),
      discount: toRupees(summary.totalDiscountsPaise),
      netSales: toRupees(summary.netSalesPaise),
      convFee: toRupees(summary.convenienceFeesPaise),
      customerPaid: toRupees(summary.totalCustomerCollectionsPaise),
    });
    totRow.font = { bold: true };
    ["gross", "discount", "netSales", "convFee", "customerPaid"].forEach((k) => {
      totRow.getCell(k).numFmt = inrFmt;
    });
  }

  // ── Sheet 3: Discount Analysis ──
  const wsDisc = wb.addWorksheet("Discount Analysis", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsDisc.columns = [
    { header: "Booking Reference", key: "bookingReference", width: 22 },
    { header: "Coupon Code", key: "couponCode", width: 18 },
    { header: "Discount Type", key: "discountType", width: 20 },
    { header: "Discount Amount", key: "discountAmount", width: 18 },
    { header: "Campaign / Offer Information", key: "campaignInfo", width: 32 },
  ];
  wsDisc.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  wsDisc.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10141F" } };
  wsDisc.autoFilter = "A1:E1";

  const discountedRecords = records.filter((r) => (r.discountPaise || 0) > 0);
  discountedRecords.forEach((r) => {
    const isCoupon = Boolean(r.couponCode);
    const row = wsDisc.addRow({
      bookingReference: r.bookingReference,
      couponCode: r.couponCode || "—",
      discountType: isCoupon ? (r.couponDiscountType || "Coupon") : "Promotional Offer",
      discountAmount: toRupees(r.discountPaise),
      campaignInfo: isCoupon ? (r.couponName || "GoldenFrames Coupon") : (r.offerTitle || "Promotional Offer"),
    });
    row.getCell("discountAmount").numFmt = inrFmt;
  });

  return wb.xlsx.writeBuffer();
}

module.exports = {
  generateSalesPdfBuffer,
  generateSalesExcelBuffer,
};
