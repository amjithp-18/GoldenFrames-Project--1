const bcrypt = require("bcrypt");
const Admin = require("../models/admin");
const emailServices = require("./emailServices");
const User = require("../models/user");
const Manager = require("../models/manager");

const login = async (LoginData)=>{
    const admin = await Admin.findOne({
        email : LoginData.email
    });
        

    if (!admin) {
        return {
            success: false,
            message: "Invalid email or password"
        };
    }

   

    const passwordMatch = await bcrypt.compare(
        LoginData.password,
        admin.password
    );
    

    if(!passwordMatch){
        return{
            success: false,
            message : "Invalid email or password"
        }
    };

    return {
        success : true,
        admin
    };
};

const forgotPassword = async (email, session) => {

    const admin = await Admin.findOne({ email });

    if (!admin) {
        return {
            success: false,
            message: "Admin not found"
        };
    }

    const otp = Math.floor(100000 + Math.random() * 900000);

    session.adminOtp = otp;
    session.adminEmail = email;

    console.log("OTP:", otp);

    try {
        await emailServices.sendOTP(email, otp);
        console.log("Email sent successfully");
    } catch (error) {
        console.error("Email Error:", error);
    }


    return {
        success: true
    };
};

const verifyOtp = async (otp, session) => {
    console.log("Entered OTP:", otp);
    console.log("Session OTP:", session.adminOtp);
    console.log("Type of Entered OTP:", typeof otp);
    console.log("Type of Session OTP:", typeof session.adminOtp);

    if (Number(otp) !== session.adminOtp) {
        return {
            success: false,
            message: "Invalid OTP"
        };
    }

    session.adminOtpVerified = true;

    return {
        success: true
    };
};

const resetPassword = async (data, session) => {
    if (!session.adminEmail) {
        return {
            success: false,
            message: "Session expired. Please start the password reset process again."
        };
    }

    const { password, confirmPassword } = data;

    if (!password || !confirmPassword) {
        return {
            success: false,
            message: "Please fill in all password fields."
        };
    }

    if (password !== confirmPassword) {
        return {
            success: false,
            message: "Passwords do not match."
        };
    }

    if (password.length < 8) {
        return {
            success: false,
            message: "Password must be at least 8 characters long."
        };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const admin = await Admin.findOneAndUpdate(
        { email: session.adminEmail },
        { password: hashedPassword }
    );

    if (!admin) {
        return {
            success: false,
            message: "Admin account not found."
        };
    }

    // Clean up session state after successful reset
    delete session.adminOtp;
    delete session.adminOtpVerified;
    delete session.adminEmail;

    return {
        success: true
    };
};

const getUsers = async (queryParams = {}) => {

    try {

        const {
            page = 1,
            limit = 10,
            search = '',
            status = 'all',
            sort = 'newest'
        } = queryParams;

        const pageNum  = Math.max(1, parseInt(page, 10));
        const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10)));
        const skip     = (pageNum - 1) * limitNum;

        // --- Build filter query ---
        const query = {};

        // Search across name and email
        if (search && search.trim()) {
            const regex = new RegExp(search.trim(), 'i');
            query.$or = [{ name: regex }, { email: regex }];
        }

        // Status filter
        if (status === 'active') {
            query.isBlocked  = false;
            query.isVerified = true;
        } else if (status === 'blocked') {
            query.isBlocked  = true;
        } else if (status === 'inactive') {
            query.isBlocked  = false;
            query.isVerified = false;
        } else {
            // 'all' tab — exclude blocked users; they live only in the Blocked tab
            query.isBlocked = false;
        }

        // --- Build sort ---
        let sortObj = { createdAt: -1 };
        if (sort === 'oldest') sortObj = { createdAt: 1 };
        else if (sort === 'name') sortObj = { name: 1 };

        // --- Fetch paginated users ---
        const [users, totalCount] = await Promise.all([
            User.find(query).sort(sortObj).skip(skip).limit(limitNum),
            User.countDocuments(query)
        ]);

        const totalPages = Math.ceil(totalCount / limitNum);

        // --- Fetch stats (always from full collection) ---
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const [totalUsers, activeUsers, blockedUsers, newUsersThisMonth] = await Promise.all([
            User.countDocuments({}),
            User.countDocuments({ isBlocked: false, isVerified: true }),
            User.countDocuments({ isBlocked: true }),
            User.countDocuments({ createdAt: { $gte: startOfMonth } })
        ]);

        return {
            success: true,
            users,
            pagination: {
                currentPage: pageNum,
                totalPages,
                totalCount,
                limit: limitNum,
                hasPrev: pageNum > 1,
                hasNext: pageNum < totalPages
            },
            stats: {
                totalUsers,
                activeUsers,
                blockedUsers,
                newUsersThisMonth
            },
            filters: { search, status, sort }
        };

    } catch (error) {

        console.log(error);

        return {
            success: false,
            message: "Unable to fetch users."
        };

    }

};

const toggleBlockUser = async (userId) => {

    const user = await User.findById(userId);

    if (!user) {
        return {
            success: false,
            message: "User not found"
        };
    }

    user.isBlocked = !user.isBlocked;

    await user.save();

    return {
        success: true,
        message: user.isBlocked
            ? "User blocked successfully."
            : "User unblocked successfully.",
        isBlocked: user.isBlocked
    };
};

const getManagers = async (queryParams = {}) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            status = 'all',
            sort = 'newest'
        } = queryParams;

        const pageNum  = Math.max(1, parseInt(page, 10));
        const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10)));
        const skip     = (pageNum - 1) * limitNum;

        // --- Build filter query ---
        const query = {};

        // Search across name, email, phone, theaterName
        if (search && search.trim()) {
            const regex = new RegExp(search.trim(), 'i');
            query.$or = [
                { name: regex },
                { email: regex },
                { phone: regex },
                { theaterName: regex }
            ];
        }

        // Status filter
        if (status === 'active') {
            query.isBlocked  = false;
            query.isVerified = true;
        } else if (status === 'blocked') {
            query.isBlocked  = true;
        } else if (status === 'pending') {
            query.isBlocked  = false;
            query.isVerified = false;
        } else {
            // 'all' tab — exclude blocked managers; they live only in the Blocked tab
            query.isBlocked = false;
        }

        // --- Build sort ---
        let sortObj = { createdAt: -1 };
        if (sort === 'oldest') sortObj = { createdAt: 1 };
        else if (sort === 'name') sortObj = { name: 1 };

        // --- Fetch paginated managers ---
        const [managers, totalCount] = await Promise.all([
            Manager.find(query).sort(sortObj).skip(skip).limit(limitNum),
            Manager.countDocuments(query)
        ]);

        const totalPages = Math.ceil(totalCount / limitNum);

        // --- Fetch stats ---
        const [totalManagers, activeManagers, pendingManagers, blockedManagers] = await Promise.all([
            Manager.countDocuments({}),
            Manager.countDocuments({ isBlocked: false, isVerified: true }),
            Manager.countDocuments({ isBlocked: false, isVerified: false }),
            Manager.countDocuments({ isBlocked: true })
        ]);

        return {
            success: true,
            managers,
            pagination: {
                currentPage: pageNum,
                totalPages,
                totalCount,
                limit: limitNum,
                hasPrev: pageNum > 1,
                hasNext: pageNum < totalPages
            },
            stats: {
                totalManagers,
                activeManagers,
                pendingManagers,
                blockedManagers
            },
            filters: { search, status, sort }
        };

    } catch (error) {
        console.log(error);
        return {
            success: false,
            message: "Unable to fetch managers."
        };
    }
};

const toggleBlockManager = async (managerId) => {
    try {
        const manager = await Manager.findById(managerId);

        if (!manager) {
            return {
                success: false,
                message: "Manager not found"
            };
        }

        manager.isBlocked = !manager.isBlocked;
        await manager.save();

        return {
            success: true,
            message: manager.isBlocked
                ? "Manager blocked successfully."
                : "Manager unblocked successfully.",
            isBlocked: manager.isBlocked
        };
    } catch (error) {
        console.log(error);
        return {
            success: false,
            message: "Error toggling block state."
        };
    }
};



module.exports = {
    login,
    forgotPassword,
    verifyOtp,
    resetPassword,
    getUsers,
    toggleBlockUser,
    getManagers,
    toggleBlockManager
};