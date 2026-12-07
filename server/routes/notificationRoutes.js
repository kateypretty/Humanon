const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const notifCtrl = require("../controllers/notificationController");

router.use(verifyToken, requireStudent);

router.get("/", notifCtrl.getNotifications);
router.patch("/read-all", notifCtrl.markAllRead);
router.post("/restore-dismissed", notifCtrl.restoreDismissed);
router.patch("/:id/read", notifCtrl.markRead);
router.patch("/:id/dismiss", notifCtrl.dismissNotification);

module.exports = router;