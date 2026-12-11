const { Op } = require("sequelize");
const { Task, Subject } = require("../models");

const VALID_STATUSES = new Set(["PENDING", "IN_PROGRESS", "COMPLETED"]);
const VALID_TYPES = new Set(["ASSIGNMENT", "QUIZ", "EXAM", "PROJECT", "OTHERS"]);
const VALID_RECURRENCE = new Set(["NONE", "DAILY", "WEEKLY", "MONTHLY"]);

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

async function verifyOwnedSubject(subjectId, userId) {
  if (!subjectId) return null;
  const subj = await Subject.findOne({ where: { id: Number(subjectId), userId } });
  return subj ? subj.id : false;
}

function computeNextDueDate(currentDue, recurrence) {
  const next = new Date(currentDue);
  if (recurrence === "DAILY") next.setDate(next.getDate() + 1);
  else if (recurrence === "WEEKLY") next.setDate(next.getDate() + 7);
  else if (recurrence === "MONTHLY") next.setMonth(next.getMonth() + 1);
  return next;
}

async function spawnNextRecurringTask(task) {
  if (!task.recurrence || task.recurrence === "NONE") return null;
  const resetSubs = Array.isArray(task.subtasks)
    ? task.subtasks.map((s) => ({ ...s, done: false }))
    : [];
  return Task.create({
    userId: task.userId,
    subjectId: task.subjectId,
    title: task.title,
    description: task.description,
    taskType: task.taskType,
    priority: task.priority,
    status: "PENDING",
    dueDate: computeNextDueDate(task.dueDate, task.recurrence),
    estimatedMinutes: task.estimatedMinutes,
    subtasks: resetSubs,
    recurrence: task.recurrence,
    completedAt: null,
  });
}

exports.getTasks = async (req, res) => {
  try {
    const { q, subjectId, status, priority, sort, trashed } = req.query;
    const where = { userId: req.user.id };
    const isTrash = trashed === "true";

    if (isTrash) {
      where.deletedAt = { [Op.ne]: null };
    } else {
      if (q) where.title = { [Op.iLike]: `%${q}%` };
      if (subjectId) where.subjectId = Number(subjectId);
      if (priority) where.priority = Number(priority);

      if (status === "OVERDUE") {
        where.status = { [Op.ne]: "COMPLETED" };
        where.dueDate = { [Op.lt]: new Date() };
      } else if (status && VALID_STATUSES.has(status)) {
        where.status = status;
      }
    }

    const orderMap = {
      due_date: [["dueDate", "ASC"]],
      "-priority": [["priority", "DESC"], ["dueDate", "ASC"]],
      priority: [["priority", "ASC"], ["dueDate", "ASC"]],
    };

    const tasks = await Task.findAll({
      where,
      paranoid: !isTrash,
      include: [{ model: Subject, attributes: ["id", "name", "code", "color"] }],
      order: isTrash ? [["deletedAt", "DESC"]] : orderMap[sort] || [["dueDate", "ASC"]],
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
      recurrence,
    } = req.body;

    const cleanTitle = String(title || "").trim();
    if (cleanTitle.length < 2) {
      return res.status(400).json({ error: "Task title must be at least 2 characters." });
    }
    const dueParsed = new Date(dueDate);
    if (!dueDate || Number.isNaN(dueParsed.getTime())) {
      return res.status(400).json({ error: "Please choose a valid due date and time." });
    }

    const nextStatus = VALID_STATUSES.has(status) ? status : "PENDING";
    if (nextStatus === "PENDING" && Math.floor(dueParsed.getTime() / 60000) < Math.floor(Date.now() / 60000)) {
      return res.status(400).json({ error: "Due date and time cannot be earlier than the current date and time for a To Do task." });
    }

    const ownedSubjectId = await verifyOwnedSubject(subjectId, req.user.id);
    if (ownedSubjectId === false) {
      return res.status(404).json({ error: "Selected subject was not found." });
    }

    const rawMins =
      estimatedMinutes === undefined || estimatedMinutes === null || estimatedMinutes === ""
        ? 0
        : Number(estimatedMinutes);
    if (Number.isNaN(rawMins) || rawMins < 0 || rawMins > 1440) {
      return res.status(400).json({ error: "Estimated study time must be between 0 and 24 hours (1440 mins)." });
    }

    const nextType = VALID_TYPES.has(taskType) ? taskType : "ASSIGNMENT";
    const nextRecurrence = VALID_RECURRENCE.has(recurrence) ? recurrence : "NONE";
    const nextPriority = Math.min(3, Math.max(1, Number(priority) || 2));

    const created = await Task.create({
      userId: req.user.id,
      subjectId: ownedSubjectId,
      title: cleanTitle.slice(0, 200),
      description: String(description || "").trim().slice(0, 2000),
      taskType: nextType,
      priority: nextPriority,
      status: nextStatus,
      dueDate,
      estimatedMinutes: Math.round(rawMins),
      subtasks: sanitizeSubtasks(subtasks),
      recurrence: nextRecurrence,
      completedAt: nextStatus === "COMPLETED" ? new Date() : null,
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
      recurrence,
    } = req.body;

    const wasCompleted = task.status === "COMPLETED";
    const updates = {};

    if (title !== undefined) {
      const cleanTitle = String(title).trim();
      if (cleanTitle.length < 2) return res.status(400).json({ error: "Task title must be at least 2 characters." });
      updates.title = cleanTitle.slice(0, 200);
    }
    if (description !== undefined) updates.description = String(description).trim().slice(0, 2000);
    if (taskType !== undefined) {
      if (!VALID_TYPES.has(taskType)) return res.status(400).json({ error: "Invalid task type." });
      updates.taskType = taskType;
    }
    if (priority !== undefined) {
      const numPrio = Number(priority);
      if (![1, 2, 3].includes(numPrio)) return res.status(400).json({ error: "Priority must be Low, Medium, or High." });
      updates.priority = numPrio;
    }
    if (status !== undefined) {
      if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: "Invalid task status." });
      updates.status = status;
      if (status === "COMPLETED" && !wasCompleted) updates.completedAt = new Date();
      else if (status !== "COMPLETED") updates.completedAt = null;
    }
    if (dueDate !== undefined) {
      if (!dueDate || Number.isNaN(new Date(dueDate).getTime())) {
        return res.status(400).json({ error: "Please choose a valid due date." });
      }
      updates.dueDate = dueDate;
    }
    if (estimatedMinutes !== undefined) {
      const mins = estimatedMinutes === null || estimatedMinutes === "" ? 0 : Number(estimatedMinutes);
      if (Number.isNaN(mins) || mins < 0 || mins > 1440) {
        return res.status(400).json({ error: "Estimated study time must be between 0 and 24 hours (1440 mins)." });
      }
      updates.estimatedMinutes = Math.round(mins);
    }
    if (subjectId !== undefined) {
      const ownedSubjectId = await verifyOwnedSubject(subjectId, req.user.id);
      if (ownedSubjectId === false) return res.status(404).json({ error: "Selected subject was not found." });
      updates.subjectId = ownedSubjectId;
    }
    if (subtasks !== undefined) updates.subtasks = sanitizeSubtasks(subtasks);
    if (recurrence !== undefined) {
      updates.recurrence = VALID_RECURRENCE.has(recurrence) ? recurrence : "NONE";
    }

    await task.update(updates);

    let spawnedNext = false;
    if (!wasCompleted && task.status === "COMPLETED" && task.recurrence !== "NONE") {
      await spawnNextRecurringTask(task);
      spawnedNext = true;
    }

    const updated = await Task.findByPk(task.id, {
      include: [{ model: Subject, attributes: ["id", "name", "code", "color"] }],
    });

    return res.status(200).json({ message: "Task updated", spawnedNext, data: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.toggleTask = async (req, res) => {
  try {
    const task = await Task.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!task) return res.status(404).json({ error: "Task not found." });

    const nextDone = task.status !== "COMPLETED";
    task.status = nextDone ? "COMPLETED" : "PENDING";
    task.completedAt = nextDone ? new Date() : null;
    await task.save();

    let spawnedNext = false;
    if (nextDone && task.recurrence !== "NONE") {
      await spawnNextRecurringTask(task);
      spawnedNext = true;
    }

    return res.status(200).json({ message: "Status updated", spawnedNext, data: task });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.restoreTask = async (req, res) => {
  try {
    const task = await Task.findOne({
      where: { id: req.params.id, userId: req.user.id },
      paranoid: false,
    });
    if (!task) return res.status(404).json({ error: "Task not found in Trash." });

    await task.restore();
    return res.status(200).json({ message: "Task restored", data: task });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteTask = async (req, res) => {
  try {
    const force = req.query.force === "true";
    const task = await Task.findOne({
      where: { id: req.params.id, userId: req.user.id },
      paranoid: !force,
    });
    if (!task) return res.status(404).json({ error: "Task not found." });

    await task.destroy({ force });
    return res.status(200).json({ message: force ? "Task permanently deleted" : "Task moved to Trash" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};