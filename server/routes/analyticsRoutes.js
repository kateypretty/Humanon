const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const analyticsCtrl = require("../controllers/analyticsController");

router.use(verifyToken, requireStudent);
router.get("/summary", analyticsCtrl.getSummary);

module.exports = router;