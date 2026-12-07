const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const taskCtrl = require("../controllers/taskController");

router.use(verifyToken, requireStudent);

router.get("/", taskCtrl.getTasks);
router.post("/", taskCtrl.createTask);
router.put("/:id", taskCtrl.updateTask);
router.patch("/:id/toggle", taskCtrl.toggleTask);
if (typeof taskCtrl.restoreTask === "function") {
  router.post("/:id/restore", taskCtrl.restoreTask);
}
router.delete("/:id", taskCtrl.deleteTask);

module.exports = router;