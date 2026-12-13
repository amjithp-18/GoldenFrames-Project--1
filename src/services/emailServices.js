const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

const sendOTP = async (email, otp) => {
    console.log("Sending email to:", email);
    console.log("OTP:", otp);
    
    await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "GoldenFrames Email Verification",
        html: `
            <h2>Welcome to GoldenFrames</h2>
            <p>Your OTP is:</p>
            <h1>${otp}</h1>
            <p>This OTP is valid for 5 minutes.</p>
        `
    });
};


const sendShowCancellationNotification = async ({
    to,
    customerName,
    movieTitle,
    theaterName,
    screenName,
    showDate,
    startTime,
    bookingReference,
    cancellationReason,
    refundReference,
    refundAmountRupees,
    refundStatus = "pending",
}) => {
    if (!to || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        return { sent: false, skipped: true };
    }
    try {
        const formattedDate = showDate
            ? new Date(showDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
            : "";
        const refundLine = refundReference
            ? `<p>A refund request (<strong>${refundReference}</strong>) for <strong>₹${Number(refundAmountRupees || 0).toFixed(2)}</strong> has been created and is currently <strong>${refundStatus}</strong> for administrator review.</p>`
            : `<p>Your unpaid/pending reservation has been released with no charge.</p>`;

        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to,
            subject: `Show Cancelled: ${movieTitle || "Movie"} (${bookingReference}) — GoldenFrames`,
            html: `
                <h2>Show Cancellation Notice</h2>
                <p>Hi ${customerName || "Customer"},</p>
                <p>We regret to inform you that the scheduled show for <strong>${movieTitle || "your movie"}</strong> at <strong>${theaterName || "Theater"}</strong> (${screenName || "Screen"}) on <strong>${formattedDate} ${startTime || ""}</strong> has been cancelled.</p>
                <p><strong>Booking Reference:</strong> ${bookingReference}</p>
                ${cancellationReason ? `<p><strong>Reason:</strong> ${cancellationReason}</p>` : ""}
                ${refundLine}
                <p>Thank you for your patience,<br>GoldenFrames Team</p>
            `,
        });
        return { sent: true };
    } catch (err) {
        console.error("Show cancellation email error:", err.message);
        return { sent: false, error: err.message };
    }
};

const sendRefundStatusNotification = async ({
    to,
    customerName,
    bookingReference,
    refundReference,
    refundAmountRupees,
    status,
    refundMethod,
    reason,
}) => {
    if (!to || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        return { sent: false, skipped: true };
    }
    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to,
            subject: `Refund ${String(status || "updated").toUpperCase()}: ${refundReference} — GoldenFrames`,
            html: `
                <h2>Refund Status Update</h2>
                <p>Hi ${customerName || "Customer"},</p>
                <p>Your refund request <strong>${refundReference}</strong> for booking <strong>${bookingReference}</strong> is now <strong>${status}</strong>.</p>
                <p><strong>Refund Amount:</strong> ₹${Number(refundAmountRupees || 0).toFixed(2)}</p>
                ${refundMethod ? `<p><strong>Refund Method:</strong> ${refundMethod}</p>` : ""}
                ${reason ? `<p><strong>Note:</strong> ${reason}</p>` : ""}
                <p>GoldenFrames Team</p>
            `,
        });
        return { sent: true };
    } catch (err) {
        console.error("Refund status email error:", err.message);
        return { sent: false, error: err.message };
    }
};

module.exports = {
    sendOTP,
    sendShowCancellationNotification,
    sendRefundStatusNotification,
};
