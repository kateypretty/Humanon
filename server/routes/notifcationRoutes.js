const express = require("express");
const { Op } = require("sequelize");
const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const { Task, Subject, User } = require("../models");

router.use(verifyToken);

router.get("/", async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ["enableReminders", "reminderHours"],
    });

    if (user && user.enableReminders === false) {
      return res.status(200).json({
        count: 0,
        remindersDisabled: true,
        reminderHours: user.reminderHours || 48,
        data: [],
      });
    }

    const reminderHours = user?.reminderHours || 48;
    const now = new Date();
    const horizon = new Date(now.getTime() + reminderHours * 60 * 60 * 1000);

    const tasks = await Task.findAll({
      where: {
        userId: req.user.id,
        status: { [Op.ne]: "COMPLETED" },
        dueDate: { [Op.lte]: horizon },
      },
      include: [{ model: Subject, attributes: ["id", "name", "color"] }],
      order: [["dueDate", "ASC"]],
    });

    const notifications = tasks.map((t) => {
      const isOverdue = new Date(t.dueDate) < now;
      return {
        id: t.id,
        title: isOverdue ? `Overdue: ${t.title}` : `Upcoming Deadline: ${t.title}`,
        taskTitle: t.title,
        taskType: t.taskType,
        priority: t.priority,
        type: isOverdue ? "OVERDUE" : "DUE_SOON",
        dueDate: t.dueDate,
        subject: t.Subject || null,
      };
    });

    return res.status(200).json({
      count: notifications.length,
      remindersDisabled: false,
      reminderHours,
      data: notifications,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
