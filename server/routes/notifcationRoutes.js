const express = require("express");
const { Op } = require("sequelize");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const { Task, Subject } = require("../models");

router.use(verifyToken);

router.get("/", async (req, res) => {
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    const tasks = await Task.findAll({
      where: {
        userId: req.user.id,
        status: { [Op.ne]: "COMPLETED" },
        dueDate: { [Op.lte]: soon },
      },
      include: [{ model: Subject, attributes: ["id", "name", "color"] }],
      order: [["dueDate", "ASC"]],
    });

    const notifications = tasks.map((t) => {
      const isOverdue = new Date(t.dueDate) < now;
      return {
        id: t.id,
        title: isOverdue ? `Overdue: ${t.title}` : `Upcoming Deadline: ${t.title}`,
        type: isOverdue ? "OVERDUE" : "DUE_SOON",
        dueDate: t.dueDate,
        subject: t.Subject || null,
      };
    });

    return res.status(200).json({ count: notifications.length, data: notifications });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;