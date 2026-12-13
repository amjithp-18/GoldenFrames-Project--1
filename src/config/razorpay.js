const Razorpay = require("razorpay");

function getRazorpayKeySecret() {
  const rawSecret = process.env.RAZORPAY_KEY_SECRET || "";
  return rawSecret.includes(",") ? rawSecret.split(",")[1].trim() : rawSecret.trim();
}

function getRazorpayKeyId() {
  return (process.env.RAZORPAY_KEY_ID || "").trim();
}

const razorpay = new Razorpay({
  key_id: getRazorpayKeyId(),
  key_secret: getRazorpayKeySecret(),
});

module.exports = razorpay;
module.exports.getRazorpayKeyId = getRazorpayKeyId;
module.exports.getRazorpayKeySecret = getRazorpayKeySecret;
