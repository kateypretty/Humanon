const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const subjCtrl = require("../controllers/subjectController");

router.use(verifyToken);

router.get("/", subjCtrl.getSubjects);
router.post("/", subjCtrl.createSubject);
router.delete("/:id", subjCtrl.deleteSubject);

module.exports = router;