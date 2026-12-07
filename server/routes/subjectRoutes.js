const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const subjCtrl = require("../controllers/subjectController");

router.use(verifyToken, requireStudent);

router.get("/", subjCtrl.getSubjects);
router.post("/", subjCtrl.createSubject);
router.put("/:id", subjCtrl.updateSubject);
router.delete("/:id", subjCtrl.deleteSubject);

module.exports = router;