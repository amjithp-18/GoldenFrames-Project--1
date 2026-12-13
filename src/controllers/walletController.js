const walletService = require("../services/walletService");
const HTTP_STATUS = require("../constants/statusCodes");

/**
 * Extracts normalized user ID from request session or Passport user.
 */
function getAuthUserId(req) {
  return (
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id ||
    null
  );
}

/**
 * GET /api/wallet or GET /api/wallet/balance
 * Returns JSON with wallet balance and metadata.
 */
exports.getWalletBalanceApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please log in to view your wallet",
      });
    }

    const wallet = await walletService.getWalletDetails(userId);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      wallet,
    });
  } catch (err) {
    console.error("getWalletBalanceApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to retrieve wallet balance",
    });
  }
};

/**
 * GET /api/wallet/transactions
 * Returns paginated transactions for the authenticated user.
 */
exports.getWalletTransactionsApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please log in to view transactions",
      });
    }

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;

    const data = await walletService.getWalletTransactions(userId, { page, limit });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ...data,
    });
  } catch (err) {
    console.error("getWalletTransactionsApi error:", err);
    return res.status(err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: err.message || "Failed to retrieve wallet transactions",
    });
  }
};

/**
 * POST /wallet/topup/create-order or /api/wallet/topup/create-order
 * Creates Razorpay order for wallet top-up.
 */
exports.createTopupOrderApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please log in to add money to your wallet",
      });
    }

    const { amount } = req.body;
    const orderData = await walletService.createTopupOrder(userId, amount);

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Top-up order created successfully",
      data: orderData,
    });
  } catch (err) {
    console.error("createTopupOrderApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to create top-up order",
    });
  }
};

/**
 * POST /wallet/topup/verify or /api/wallet/topup/verify
 * Cryptographically verifies payment signature and atomically credits wallet balance.
 */
exports.verifyTopupPaymentApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please log in to verify payment",
      });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    const result = await walletService.verifyTopupPayment(userId, {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      wallet: result.wallet,
      transaction: result.transaction,
    });
  } catch (err) {
    console.error("verifyTopupPaymentApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Payment verification failed",
    });
  }
};

/**
 * POST /wallet/webhook or /api/wallet/webhook
 * Handles Razorpay webhook events for top-ups idempotently.
 */
exports.handleWebhookApi = async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const rawBody = req.rawBody || JSON.stringify(req.body);

    const result = await walletService.processWebhookEvent(rawBody, signature);

    return res.status(HTTP_STATUS.OK).json({
      status: "ok",
      ...result,
    });
  } catch (err) {
    console.error("handleWebhookApi error:", err.message);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      status: "error",
      message: err.message || "Webhook processing error",
    });
  }
};

/**
 * GET /profile/wallet (and GET /wallet)
 * Renders the User Wallet Dashboard page inside the account layout.
 */
exports.renderWalletPage = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.redirect("/login?redirect=/profile/wallet");
    }

    const User = require("../models/user");
    const [userDoc, wallet, txnData] = await Promise.all([
      User.findById(userId).select("name email phone profileImage isVerified createdAt").lean(),
      walletService.getWalletDetails(userId),
      walletService.getWalletTransactions(userId, { page: 1, limit: 10 }),
    ]);

    const activeUser = userDoc || req.session.user || req.user || {};

    return res.render("user/wallet", {
      title: "My Wallet — GoldenFrames Account",
      activeTab: "wallet",
      wallet,
      transactions: txnData.transactions || [],
      pagination: {
        page: txnData.page,
        limit: txnData.limit,
        total: txnData.total,
        totalPages: txnData.totalPages,
      },
      user: activeUser,
      error: null,
      successMessage: req.query.success || null,
      errorMessage: req.query.error || null,
    });
  } catch (err) {
    console.error("renderWalletPage error:", err);
    return res.render("user/wallet", {
      title: "My Wallet — GoldenFrames Account",
      activeTab: "wallet",
      wallet: {
        balancePaise: 0,
        balanceRupees: 0,
        currency: "INR",
        isActive: true,
      },
      transactions: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
      },
      user: req.session.user || req.user || {},
      error: err.message || "Unable to load wallet at this time",
      successMessage: null,
      errorMessage: err.message || "Unable to load wallet at this time",
    });
  }
};

