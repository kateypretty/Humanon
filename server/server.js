require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");

const { sequelize, User } = require("./models");
const authRoutes = require("./routes/authRoutes");
const subjectRoutes = require("./routes/subjectRoutes");
const taskRoutes = require("./routes/taskRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const sessionRoutes = require("./routes/sessionRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const adminRoutes = require("./routes/adminRoutes");
const supportRoutes = require("./routes/supportRoutes");

const app = express();
const PORT = process.env.PORT || 4000;
const publicDir = path.join(__dirname, "../public");

// 1. Middleware & Public Landing Entry (5mb limit supports profile photo uploads)
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// Serve Landing Page on root "/" before static files so "/index.html" stays the Dashboard
app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "landing.html"));
});

app.use(express.static(publicDir, { index: false }));

// 2. Modular API Routes
app.use("/api/auth", authRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/support", supportRoutes);

// 3. Database Connection & Server Startup
async function start() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });

    if (process.env.BOOTSTRAP_ADMIN_USERNAME) {
      const targetUser = await User.findOne({ where: { username: process.env.BOOTSTRAP_ADMIN_USERNAME.trim() } });
      if (targetUser && targetUser.role !== "ADMIN") {
        await targetUser.update({ role: "ADMIN" });
        console.log(`Promoted '${targetUser.username}' to ADMIN via BOOTSTRAP_ADMIN_USERNAME.`);
      }
    }

    const adminCount = await User.count({ where: { role: "ADMIN" } });
    if (adminCount === 0) {
      console.log("Notice: No ADMIN user exists yet. Register as the first user or set BOOTSTRAP_ADMIN_USERNAME in .env.");
    }

    console.log("PostgreSQL connected & Sequelize models synced.");
    app.listen(PORT, () => {
      console.log(`Humanon running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start Humanon server:", err);
    process.exit(1);
  }
}

start();