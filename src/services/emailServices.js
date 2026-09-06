const nodemailer = require("nodemailer");
const { verifyResetOtp } = require("../controllers/authController");

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }

})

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

 exports. verifyResetOtp = async (req, res) => {
    try {
        
        const enteredOtp =
            req.body.otp1 +
            req.body.otp2 +
            req.body.otp3 +
            req.body.otp4 +
            req.body.otp5 +
            req.body.otp6;

        console.log("Entered OTP:", enteredOtp);
        console.log("Session OTP:", req.session.resetOtp);

        
        if (!req.session.resetOtp) {
            return res.render("user/reset-otp", {
                error: "OTP expired. Please request a new OTP."
            });
        }

        // Compare OTP values
        if (String(enteredOtp) !== String(req.session.resetOtp)) {
            return res.render("user/reset-otp", {
                error: "Invalid OTP. Please enter the correct code."
            });
        }

        // Mark OTP as verified
        req.session.resetOtpVerified = true;

        // Remove OTP after successful verification
        delete req.session.resetOtp;

        return res.redirect("/reset-password");

    } catch (error) {
        console.error("Reset OTP verification error:", error);

        return res.render("user/reset-otp", {
            error: "Something went wrong. Please try again."
        });
    }
};

module.exports = {
    sendOTP,
};
