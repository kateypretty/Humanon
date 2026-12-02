const { Op } = require("sequelize");
const { Task, Subject } = require("../models");

function sanitizeSubtasks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && String(item.title || "").trim())
    .map((item, idx) => ({
      id: String(item.id || `${Date.now()}-${idx}`),
      title: String(item.title).trim().slice(0, 160),
      done: Boolean(item.done),
    }));
}

exports.getTasks = async (req, res) => {
  try {
    const { q, subjectId, status, priority, sort } = req.query;
    const where = { userId: req.user.id };

    if (q) where.title = { [Op.iLike]: `%${q}%` };
    if (subjectId) where.subjectId = subjectId;
    if (priority) where.priority = Number(priority);

    if (status === "OVERDUE") {
      where.status = { [Op.ne]: "COMPLETED" };
      where.dueDate = { [Op.lt]: new Date() };
    } else if (status) {
      where.status = status;
    }

    const orderMap = {
      due_date: [["dueDate", "ASC"]],
      "-priority": [["priority", "DESC"], ["dueDate", "ASC"]],
      priority: [["priority", "ASC"], ["dueDate", "ASC"]],
    };

    const tasks = await Task.findAll({
      where,
      include: [{ model: Subject, attributes: ["id", "name", "code", "color"] }],
      order: orderMap[sort] || [["dueDate", "ASC"]],
    });

    return res.status(200).json({ count: tasks.length, data: tasks });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createTask = async (req, res) => {
  try {
    const {
      title,
      description,
      taskType,
      priority,
      status,
      dueDate,
      estimatedMinutes,
      subjectId,
      subtasks,
    } = req.body;

    if (!title || !dueDate) {
      return res.status(400).json({ error: "Title and due date are required." });
    }

    const created = await Task.create({
      userId: req.user.id,
      subjectId: subjectId || null,
      title: title.trim(),
      description: description || "",
      taskType: taskType || "ASSIGNMENT",
      priority: Number(priority) || 2,
      status: status || "PENDING",
      dueDate,
      estimatedMinutes: Number(estimatedMinutes) || 60,
      subtasks: sanitizeSubtasks(subtasks),
    });

    const task = await Task.findByPk(created.id, {
      include: [{ model: Subject, attributes: ["id", "name", "code", "color"] }],
    });

    return res.status(201).json({ message: "Task created", data: task });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updateTask = async (req, res) => {
  try {
    const task = await Task.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!task) return res.status(404).json({ error: "Task not found." });

    const {
      title,
      description,
      taskType,
      priority,
      status,
      dueDate,
      estimatedMinutes,
      subjectId,
      subtasks,
    } = req.body;

    const updates = {};
    if (title !== undefined) updates.title = String(title).trim();
    if (description !== undefined) updates.description = String(description);
    if (taskType !== undefined) updates.taskType = taskType;
    if (priority !== undefined) updates.priority = Number(priority) || 2;
    if (status !== undefined) updates.status = status;
    if (dueDate !== undefined) updates.dueDate = dueDate;
    if (estimatedMinutes !== undefined) updates.estimatedMinutes = Number(estimatedMinutes) || 60;
    if (subjectId !== undefined) updates.subjectId = subjectId || null;
    if (subtasks !== undefined) updates.subtasks = sanitizeSubtasks(subtasks);

    await task.update(updates);

    const updated = await Task.findByPk(task.id, {
      include: [{ model: Subject, attributes: ["id", "name", "code", "color"] }],
    });

    return res.status(200).json({ message: "Task updated", data: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.toggleTask = async (req, res) => {
  try {
    const task = await Task.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!task) return res.status(404).json({ error: "Task not found." });

    task.status = task.status === "COMPLETED" ? "PENDING" : "COMPLETED";
    await task.save();
    return res.status(200).json({ message: "Status toggled", data: task });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteTask = async (req, res) => {
  try {
    const task = await Task.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!task) return res.status(404).json({ error: "Task not found." });

    await task.destroy();
    return res.status(200).json({ message: "Task deleted" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
