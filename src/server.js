const dotenv = require("dotenv");
dotenv.config();


const connectDB = require("./config/db");
const app = require("./app");
const financeService = require("./services/financeService");

connectDB();

// Periodically mark past scheduled shows as completed and unlock pending theater earnings
const SHOW_SYNC_INTERVAL_MS = 5 * 60 * 1000;
setTimeout(() => {
  financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
    console.error("Initial show completion sync error:", err.message);
  });
}, 5000);
setInterval(() => {
  financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
    console.error("Scheduled show completion sync error:", err.message);
  });
}, SHOW_SYNC_INTERVAL_MS);

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});