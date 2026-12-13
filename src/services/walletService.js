const crypto = require("crypto");
const mongoose = require("mongoose");
const razorpay = require("../config/razorpay");
const { getRazorpayKeyId, getRazorpayKeySecret } = require("../config/razorpay");
const Wallet = require("../models/wallet");
const WalletTransaction = require("../models/walletTransaction");
const User = require("../models/user");
const HTTP_STATUS = require("../constants/statusCodes");

const MIN_TOPUP_RUPEES = 10;
const MAX_TOPUP_RUPEES = 50000;

/**
 * Normalizes user ID across session, Passport, or raw ObjectId/string.
 */
function normalizeUserId(userId) {
  if (!userId) return null;
  if (typeof userId === "object" && userId._id) return userId._id.toString();
  if (typeof userId === "object" && userId.id) return userId.id.toString();
  return userId.toString();
}

/**
 * Atomically retrieves or creates a wallet for a user.
 * Idempotent: safe against concurrent calls without race conditions.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<Object>} Wallet document
 */
async function getOrCreateWallet(userId) {
  const normUserId = normalizeUserId(userId);
  if (!normUserId || !mongoose.Types.ObjectId.isValid(normUserId)) {
    const error = new Error("Invalid user ID for wallet retrieval");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // Fast-path: find existing wallet
  let wallet = await Wallet.findOne({ user: normUserId });
  if (wallet) {
    return wallet;
  }

  // Atomic upsert to avoid duplicate key error under concurrent registration/login
  try {
    wallet = await Wallet.findOneAndUpdate(
      { user: normUserId },
      {
        $setOnInsert: {
          user: normUserId,
          balancePaise: 0,
          currency: "INR",
          isActive: true,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        setDefaultsOnInsert: true,
      }
    );
    return wallet;
  } catch (err) {
    // In case of duplicate key race, fetch the existing one
    if (err.code === 11000) {
      wallet = await Wallet.findOne({ user: normUserId });
      if (wallet) return wallet;
    }
    throw err;
  }
}

/**
 * Retrieves wallet summary for user including balance in both paise and rupees.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<Object>} Wallet details
 */
async function getWalletDetails(userId) {
  const wallet = await getOrCreateWallet(userId);

  return {
    walletId: wallet._id,
    userId: wallet.user,
    balancePaise: wallet.balancePaise,
    balanceRupees: wallet.balancePaise / 100,
    currency: wallet.currency,
    isActive: wallet.isActive,
    createdAt: wallet.createdAt,
    updatedAt: wallet.updatedAt,
  };
}

/**
 * Retrieves paginated transactions for a user's wallet.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {Object} options - { page: 1, limit: 10 }
 * @returns {Promise<Object>} { transactions, total, page, limit, totalPages }
 */
async function getWalletTransactions(userId, options = {}) {
  const normUserId = normalizeUserId(userId);
  if (!normUserId || !mongoose.Types.ObjectId.isValid(normUserId)) {
    return { transactions: [], total: 0, page: 1, limit: 10, totalPages: 1 };
  }

  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.max(1, Math.min(50, parseInt(options.limit, 10) || 10));
  const skip = (page - 1) * limit;

  const [transactions, total] = await Promise.all([
    WalletTransaction.find({ user: normUserId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WalletTransaction.countDocuments({ user: normUserId }),
  ]);

  const formatted = transactions.map((t) => ({
    ...t,
    amountRupees: (t.amountPaise || 0) / 100,
    balanceAfterRupees: (t.balanceAfterPaise || 0) / 100,
    formattedDate: t.createdAt
      ? new Date(t.createdAt).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "N/A",
  }));

  return {
    transactions: formatted,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Initiates Razorpay Order creation for wallet top-up.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {number} amount In Rupees
 * @returns {Promise<Object>} Razorpay order details
 */
async function createTopupOrder(userId, amount) {
  const normUserId = normalizeUserId(userId);
  if (!normUserId || !mongoose.Types.ObjectId.isValid(normUserId)) {
    const error = new Error("User authentication required");
    error.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw error;
  }

  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < MIN_TOPUP_RUPEES || numAmount > MAX_TOPUP_RUPEES) {
    const error = new Error(`Top-up amount must be between ₹${MIN_TOPUP_RUPEES} and ₹${MAX_TOPUP_RUPEES.toLocaleString("en-IN")}`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const wallet = await getOrCreateWallet(normUserId);
  if (!wallet.isActive) {
    const error = new Error("Your wallet account is inactive. Please contact support.");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const amountPaise = Math.round(numAmount * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    const error = new Error("Invalid top-up amount calculation");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const receipt = `TOPUP_${Date.now()}_${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  // Create official Razorpay order
  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: receipt,
    notes: {
      userId: normUserId,
      walletId: wallet._id.toString(),
      type: "wallet_topup",
    },
  });

  // Create pending transaction record
  await WalletTransaction.create({
    wallet: wallet._id,
    user: normUserId,
    type: "credit",
    source: "add_money",
    amountPaise: amountPaise,
    balanceAfterPaise: wallet.balancePaise,
    status: "pending",
    idempotencyKey: `topup_order_${order.id}`,
    description: `Wallet Top-up of ₹${numAmount} (Pending)`,
    paymentDetails: {
      razorpayOrderId: order.id,
    },
  });

  return {
    keyId: getRazorpayKeyId(),
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    amountRupees: numAmount,
    receipt: receipt,
  };
}

/**
 * Atomically verifies a top-up payment and credits the user's wallet.
 * Strictly designed for standalone MongoDB (no multi-document transactions).
 * Idempotent: repeated calls with the same payment id return success immediately with current balance.
 *
 * @param {string|null} userId
 * @param {Object} paymentData - { razorpay_order_id, razorpay_payment_id, razorpay_signature, isWebhook }
 * @returns {Promise<Object>} Verification result and updated wallet balance
 */
async function verifyTopupPayment(userId, paymentData = {}) {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, isWebhook = false } = paymentData;

  if (!razorpay_order_id || !razorpay_payment_id) {
    const error = new Error("Missing required payment verification parameters");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 1. Verify cryptographic signature if not called via pre-verified webhook
  if (!isWebhook) {
    if (!razorpay_signature) {
      const error = new Error("Missing payment signature");
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }

    const secret = getRazorpayKeySecret();
    if (!secret) {
      const error = new Error("Razorpay secret not configured on server");
      error.statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR;
      throw error;
    }

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "utf-8");
    const providedBuffer = Buffer.from(razorpay_signature, "utf-8");

    const isValidSignature =
      expectedBuffer.length === providedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, providedBuffer);

    if (!isValidSignature) {
      const error = new Error("Invalid payment signature. Verification failed.");
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }
  }

  // 2. Fast idempotency check: has this payment ID already completed?
  const alreadyProcessed = await WalletTransaction.findOne({
    "paymentDetails.razorpayPaymentId": razorpay_payment_id,
    status: "completed",
  });

  if (alreadyProcessed) {
    const wallet = await Wallet.findById(alreadyProcessed.wallet);
    return {
      success: true,
      alreadyProcessed: true,
      message: "Payment already verified and credited",
      wallet: {
        balancePaise: wallet.balancePaise,
        balanceRupees: wallet.balancePaise / 100,
        currency: wallet.currency,
      },
      transaction: alreadyProcessed,
    };
  }

  // 3. Find the pending transaction for this Razorpay order
  const pendingTxn = await WalletTransaction.findOne({
    "paymentDetails.razorpayOrderId": razorpay_order_id,
  });

  if (!pendingTxn) {
    const error = new Error("Top-up order record not found");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  // Verify ownership if user ID provided
  const normUserId = normalizeUserId(userId);
  if (normUserId && pendingTxn.user.toString() !== normUserId) {
    const error = new Error("Top-up order does not belong to the authenticated user");
    error.statusCode = HTTP_STATUS.FORBIDDEN;
    throw error;
  }

  if (pendingTxn.status === "completed") {
    const wallet = await Wallet.findById(pendingTxn.wallet);
    return {
      success: true,
      alreadyProcessed: true,
      message: "Payment already completed",
      wallet: {
        balancePaise: wallet.balancePaise,
        balanceRupees: wallet.balancePaise / 100,
        currency: wallet.currency,
      },
      transaction: pendingTxn,
    };
  }

  // 4. Atomically transition transaction from pending -> processing (concurrency race guard)
  const lockedTxn = await WalletTransaction.findOneAndUpdate(
    {
      _id: pendingTxn._id,
      status: { $in: ["pending", "processing"] },
    },
    {
      $set: {
        status: "processing",
        "paymentDetails.razorpayPaymentId": razorpay_payment_id,
      },
    },
    { returnDocument: "after" }
  );

  if (!lockedTxn) {
    // Another concurrent call completed the transition
    const checkedAgain = await WalletTransaction.findById(pendingTxn._id);
    const wallet = await Wallet.findById(pendingTxn.wallet);
    return {
      success: true,
      alreadyProcessed: true,
      wallet: {
        balancePaise: wallet.balancePaise,
        balanceRupees: wallet.balancePaise / 100,
        currency: wallet.currency,
      },
      transaction: checkedAgain,
    };
  }

  // 5. Atomic conditional update on Wallet: increment balancePaise
  const updatedWallet = await Wallet.findOneAndUpdate(
    { _id: lockedTxn.wallet, isActive: true },
    { $inc: { balancePaise: lockedTxn.amountPaise } },
    { returnDocument: "after" }
  );

  if (!updatedWallet) {
    await WalletTransaction.updateOne(
      { _id: lockedTxn._id },
      { $set: { status: "failed", description: "Top-up failed: Wallet not found or inactive" } }
    );
    const error = new Error("User wallet is inactive or unavailable");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 6. Finalize transaction record
  lockedTxn.status = "completed";
  lockedTxn.balanceAfterPaise = updatedWallet.balancePaise;
  lockedTxn.description = `Wallet Top-up of ₹${lockedTxn.amountPaise / 100}`;
  lockedTxn.idempotencyKey = `topup_success_${razorpay_payment_id}`;
  lockedTxn.paymentDetails.razorpayPaymentId = razorpay_payment_id;
  await lockedTxn.save();

  return {
    success: true,
    alreadyProcessed: false,
    message: `₹${lockedTxn.amountPaise / 100} successfully credited to your wallet`,
    wallet: {
      balancePaise: updatedWallet.balancePaise,
      balanceRupees: updatedWallet.balancePaise / 100,
      currency: updatedWallet.currency,
    },
    transaction: lockedTxn,
  };
}

/**
 * Processes incoming Razorpay Webhook events for wallet top-up.
 *
 * @param {Buffer|string} rawBody
 * @param {string} signature
 * @returns {Promise<Object>} Webhook processing result
 */
async function processWebhookEvent(rawBody, signature) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (webhookSecret && signature) {
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "utf-8");
    const providedBuffer = Buffer.from(signature, "utf-8");

    if (
      expectedBuffer.length !== providedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
      const error = new Error("Invalid webhook signature");
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }
  }

  const payload = typeof rawBody === "string" || Buffer.isBuffer(rawBody)
    ? JSON.parse(rawBody.toString("utf8"))
    : rawBody;

  const event = payload.event;
  if (event === "payment.captured" || event === "order.paid") {
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;

    const notes = paymentEntity?.notes || orderEntity?.notes || {};
    if (notes.type === "wallet_topup") {
      const orderId = paymentEntity?.order_id || orderEntity?.id;
      const paymentId = paymentEntity?.id;

      if (orderId && paymentId) {
        return await verifyTopupPayment(null, {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          isWebhook: true,
        });
      }
    }
  }

  return { received: true, event };
}

module.exports = {
  normalizeUserId,
  getOrCreateWallet,
  getWalletDetails,
  getWalletTransactions,
  createTopupOrder,
  verifyTopupPayment,
  processWebhookEvent,
  MIN_TOPUP_RUPEES,
  MAX_TOPUP_RUPEES,
};
