const paymentService = require("../services/paymentServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

/**
 * Extracts authenticated user ID from request session or passport user.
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
 * Initiates Razorpay Order creation for an active booking.
 */
const createOrder = async (req, res) => {
  try {
    const { bookingId } = req.body;
    const userId = getAuthUserId(req);

    if (!bookingId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Booking ID is required",
      });
    }

    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to continue",
      });
    }

    const order = await paymentService.createRazorpayOrder(bookingId, userId);

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Razorpay order created successfully",
      data: order,
    });
  } catch (error) {
    console.error("Create Razorpay Order Error:", error.message);

    return res.status(error.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || MESSAGES.SERVER_ERROR,
    });
  }
};

/**
 * Cryptographically verifies Razorpay payment signature and confirms reservation.
 */
const verifyPayment = async (req, res) => {
  try {
    const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const userId = getAuthUserId(req);

    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to verify payment",
      });
    }

    if (!bookingId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Missing payment verification parameters",
      });
    }

    const result = await paymentService.verifyRazorpayPayment(
      { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature },
      userId
    );

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      bookingId: result.booking._id,
      bookingReference: result.booking.bookingReference,
      redirectUrl: `/booking/confirmation/${result.booking._id}`,
    });
  } catch (error) {
    console.error("Verify Razorpay Payment Error:", error.message);

    return res.status(error.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || "Payment verification failed",
    });
  }
};

/**
 * Pays for an active booking using the user's GoldenFrames Wallet.
 */
const payWithWallet = async (req, res) => {
  try {
    const { bookingId } = req.body;
    const userId = getAuthUserId(req);

    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to pay with wallet",
      });
    }

    if (!bookingId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Booking ID is required",
      });
    }

    const result = await paymentService.payBookingWithWallet(bookingId, userId);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      bookingId: result.booking._id,
      bookingReference: result.booking.bookingReference,
      walletBalanceRupees: result.walletBalanceRupees,
      redirectUrl: `/booking/confirmation/${result.booking._id}`,
    });
  } catch (error) {
    console.error("Wallet Payment Error:", error.message);

    return res.status(error.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || "Wallet payment failed",
    });
  }
};

module.exports = {
  createOrder,
  verifyPayment,
  payWithWallet,
};
