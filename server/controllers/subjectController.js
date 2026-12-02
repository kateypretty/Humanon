const { Subject, Task } = require("../models");

exports.getSubjects = async (req, res) => {
  try {
    const [subjects, tasks] = await Promise.all([
      Subject.findAll({ where: { userId: req.user.id }, order: [["name", "ASC"]] }),
      Task.findAll({
        where: { userId: req.user.id },
        attributes: ["id", "subjectId", "status", "dueDate"],
      }),
    ]);

    const now = new Date();
    const enriched = subjects.map((subject) => {
      const subjectTasks = tasks.filter((t) => t.subjectId === subject.id);
      const completedTasks = subjectTasks.filter((t) => t.status === "COMPLETED").length;
      const activeTasks = subjectTasks.filter((t) => t.status !== "COMPLETED");
      const overdueTasks = activeTasks.filter((t) => new Date(t.dueDate) < now).length;

      return {
        ...subject.toJSON(),
        totalTasks: subjectTasks.length,
        pendingTasks: activeTasks.length,
        completedTasks,
        overdueTasks,
      };
    });

    return res.status(200).json({ data: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createSubject = async (req, res) => {
  try {
    const { name, code, color } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: "Subject name is required." });

    const subject = await Subject.create({
      userId: req.user.id,
      name: name.trim(),
      code: (code || "").trim(),
      color: color || "#4f46e5",
    });
    return res.status(201).json({ data: subject });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updateSubject = async (req, res) => {
  try {
    const subject = await Subject.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!subject) return res.status(404).json({ error: "Subject not found." });

    const { name, code, color } = req.body;
    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ error: "Subject name cannot be empty." });
    }

    await subject.update({
      ...(name !== undefined ? { name: String(name).trim() } : {}),
      ...(code !== undefined ? { code: String(code).trim() } : {}),
      ...(color !== undefined ? { color } : {}),
    });

    return res.status(200).json({ message: "Subject updated", data: subject });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.deleteSubject = async (req, res) => {
  try {
    const deleted = await Subject.destroy({ where: { id: req.params.id, userId: req.user.id } });
    if (!deleted) return res.status(404).json({ error: "Subject not found." });
    return res.status(200).json({ message: "Subject deleted" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
