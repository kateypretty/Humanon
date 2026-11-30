require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const { sequelize } = require("./models");
const verifyToken = require("./middleware/authMiddleware");
const authCtrl = require("./controllers/authController");
const taskCtrl = require("./controllers/taskController");
const subjCtrl = require("./controllers/subjectController");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// Auth REST Endpoints (Test in Postman!)
app.post("/api/auth/register", authCtrl.register);
app.post("/api/auth/login", authCtrl.login);
app.get("/api/auth/profile", verifyToken, authCtrl.getProfile);
app.put("/api/auth/settings", verifyToken, authCtrl.updateSettings);

// Subject REST Endpoints
app.get("/api/subjects", verifyToken, subjCtrl.getSubjects);
app.post("/api/subjects", verifyToken, subjCtrl.createSubject);
app.delete("/api/subjects/:id", verifyToken, subjCtrl.deleteSubject);

// Task REST Endpoints
app.get("/api/tasks", verifyToken, taskCtrl.getTasks);
app.post("/api/tasks", verifyToken, taskCtrl.createTask);
app.put("/api/tasks/:id", verifyToken, taskCtrl.updateTask);
app.patch("/api/tasks/:id/toggle", verifyToken, taskCtrl.toggleTask);
app.delete("/api/tasks/:id", verifyToken, taskCtrl.deleteTask);

async function start() {
  await sequelize.authenticate();
  await sequelize.sync({ alter: true });
  console.log("PostgreSQL connected & Sequelize models synced.");
  app.listen(PORT, () => console.log(`Humanon running at http://localhost:${PORT}`));
}

start();