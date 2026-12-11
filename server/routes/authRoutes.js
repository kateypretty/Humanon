const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const authCtrl = require("../controllers/authController");

router.post("/register", authCtrl.register);
router.post("/login", authCtrl.login);
router.get("/profile", verifyToken, authCtrl.getProfile);
router.put("/profile", verifyToken, authCtrl.updateProfile);
router.patch("/profile-photo", verifyToken, authCtrl.updateProfilePhoto);
router.put("/settings", verifyToken, authCtrl.updateSettings);

module.exports = router;