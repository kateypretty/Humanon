const { Op } = require("sequelize");
const { Task, Subject } = require("../models");

exports.getTasks = async (req, res) => {
  try {
    const { q, subjectId, status, sort } = req.query;
    const where = { userId: req.user.id };

    if (q) where.title = { [Op.iLike]: `%${q}%` };
    if (subjectId) where.subjectId = subjectId;
    if (status === "OVERDUE") {
      where.status = { [Op.ne]: "COMPLETED" };
      where.dueDate = { [Op.lt]: new Date() };
    } else if (status) {
      where.status = status;
    }

    const orderMap = {
      due_date: [["dueDate", "ASC"]],
      "-priority": [["priority", "DESC"]],
      priority: [["priority", "ASC"]],
    };

    const tasks = await Task.findAll({
      where,
      include: [{ model: Subject, attributes: ["id", "name", "color"] }],
      order: orderMap[sort] || [["dueDate", "ASC"]],
    });

    return res.status(200).json({ count: tasks.length, data: tasks });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createTask = async (req, res) => {
  try {
    const { title, description, taskType, priority, status, dueDate, estimatedMinutes, subjectId } = req.body;
    if (!title || !dueDate) {
      return res.status(400).json({ error: "Title and due date are required." });
    }
    const task = await Task.create({
      userId: req.user.id,
      subjectId: subjectId || null,
      title: title.trim(),
      description: description || "",
      taskType: taskType || "ASSIGNMENT",
      priority: Number(priority) || 2,
      status: status || "PENDING",
      dueDate,
      estimatedMinutes: Number(estimatedMinutes) || 60,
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

    await task.update(req.body);
    return res.status(200).json({ message: "Task updated", data: task });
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