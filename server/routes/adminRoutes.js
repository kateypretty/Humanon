const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");
const adminCtrl = require("../controllers/adminController");
const engagement = require("../controllers/engagementController");
const support = require("../controllers/supportController");

router.use(verifyToken, requireAdmin);

router.get("/overview", adminCtrl.getOverview);
router.get("/activity", adminCtrl.getActivity);
router.get("/engagement", engagement.getEngagement);
router.get("/support", support.getAdminTickets);
router.patch("/support/:id/resolve", support.resolveTicket);
router.get("/users", adminCtrl.getUsers);
router.patch("/users/:id/status", adminCtrl.updateUserStatus);
router.patch("/users/:id/role", adminCtrl.updateUserRole);
router.get("/announcements", adminCtrl.getAnnouncements);
router.get("/announcement-audiences", adminCtrl.getAnnouncementAudiences);
router.post("/announcements", adminCtrl.createAnnouncement);
router.patch("/announcements/:id", adminCtrl.toggleAnnouncement);
router.delete("/announcements/:id", adminCtrl.deleteAnnouncement);

module.exports = router;