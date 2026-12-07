const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");
const adminCtrl = require("../controllers/adminController");

router.use(verifyToken, requireAdmin);

router.get("/overview", adminCtrl.getOverview);
router.get("/users", adminCtrl.getUsers);
router.patch("/users/:id/status", adminCtrl.updateUserStatus);
router.patch("/users/:id/role", adminCtrl.updateUserRole);
router.get("/announcements", adminCtrl.getAnnouncements);
router.post("/announcements", adminCtrl.createAnnouncement);
router.patch("/announcements/:id", adminCtrl.toggleAnnouncement);
router.delete("/announcements/:id", adminCtrl.deleteAnnouncement);

module.exports = router;