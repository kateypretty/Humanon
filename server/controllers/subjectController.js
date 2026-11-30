const { Subject } = require("../models");

exports.getSubjects = async (req, res) => {
  const subjects = await Subject.findAll({ where: { userId: req.user.id }, order: [["name", "ASC"]] });
  return res.status(200).json({ data: subjects });
};

exports.createSubject = async (req, res) => {
  const { name, code, color } = req.body;
  if (!name) return res.status(400).json({ error: "Subject name is required." });
  const subject = await Subject.create({ userId: req.user.id, name, code, color: color || "#4f46e5" });
  return res.status(201).json({ data: subject });
};

exports.deleteSubject = async (req, res) => {
  const deleted = await Subject.destroy({ where: { id: req.params.id, userId: req.user.id } });
  if (!deleted) return res.status(404).json({ error: "Subject not found." });
  return res.status(200).json({ message: "Subject deleted" });
};