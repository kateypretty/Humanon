const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const sessionCtrl = require("../controllers/sessionController");

router.use(verifyToken, requireStudent);

router.get("/", sessionCtrl.getSessions);
router.post("/", sessionCtrl.createSession);
router.delete("/:id", sessionCtrl.deleteSession);

module.exports = router;