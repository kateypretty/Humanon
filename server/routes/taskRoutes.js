const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const taskCtrl = require("../controllers/taskController");

router.use(verifyToken);

router.get("/", taskCtrl.getTasks);
router.post("/", taskCtrl.createTask);
router.put("/:id", taskCtrl.updateTask);
router.patch("/:id/toggle", taskCtrl.toggleTask);
router.delete("/:id", taskCtrl.deleteTask);

module.exports = router;