require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");

const { sequelize } = require("./models");
const authRoutes = require("./routes/authRoutes");
const subjectRoutes = require("./routes/subjectRoutes");
const taskRoutes = require("./routes/taskRoutes");
const notificationRoutes = require("./routes/notifcationRoutes");

const app = express();
const PORT = process.env.PORT || 4000;
const publicDir = path.join(__dirname, "../public");

// 1. Middleware & Static Files
app.use(cors());
app.use(express.json());
app.use(express.static(publicDir));

// 2. Modular API Routes
app.use("/api/auth", authRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/notifications", notificationRoutes);

// 3. Default Entry Route
app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "login.html"));
});

// 4. Database Connection & Server Startup
async function start() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });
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