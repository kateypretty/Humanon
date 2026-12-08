const { Op } = require("sequelize");
const { SupportTicket, User } = require("../models");

const PAGE_SIZE = 25;
const STATUS_FILTERS = new Set(["OPEN", "RESOLVED", "ALL"]);

async function listTickets(req, res, where, include) {
  const before = req.query.before === undefined ? null : Number(req.query.before);
  if (before !== null && (!Number.isInteger(before) || before < 1 || before > 2_147_483_647)) {
    return res.status(400).json({ error: "Invalid ticket cursor." });
  }

  const rows = await SupportTicket.findAll({
    where: { ...where, ...(before === null ? {} : { id: { [Op.lt]: before } }) },
    include,
    order: [["id", "DESC"]],
    limit: PAGE_SIZE + 1,
  });
  const data = rows.slice(0, PAGE_SIZE);
  return res.json({ data, nextCursor: rows.length > PAGE_SIZE ? data.at(-1).id : null });
}

exports.getStudentTickets = async (req, res) => {
  try {
    return await listTickets(req, res, { studentId: req.user.id });
  } catch (err) {
    console.error("Failed to load student tickets:", err);
    return res.status(500).json({ error: "Could not load your support requests." });
  }
};

exports.createTicket = async (req, res) => {
  const { subject, description } = req.body || {};
  if (typeof subject !== "string" || !subject.trim() || subject.trim().length > 120) {
    return res.status(400).json({ error: "Enter a subject between 1 and 120 characters." });
  }
  if (typeof description !== "string" || !description.trim() || description.trim().length > 2000) {
    return res.status(400).json({ error: "Enter a description between 1 and 2,000 characters." });
  }

  try {
    const ticket = await SupportTicket.create({
      studentId: req.user.id,
      subject: subject.trim(),
      description: description.trim(),
    });
    return res.status(201).json({ data: ticket });
  } catch (err) {
    console.error("Failed to create support ticket:", err);
    return res.status(500).json({ error: "Could not submit your support request." });
  }
};

exports.getAdminTickets = async (req, res) => {
  const status = req.query.status ?? "OPEN";
  if (!STATUS_FILTERS.has(status)) return res.status(400).json({ error: "Invalid ticket status." });

  try {
    return await listTickets(req, res, status === "ALL" ? {} : { status }, [
      { model: User, as: "student", attributes: ["name", "username"] },
    ]);
  } catch (err) {
    console.error("Failed to load support inbox:", err);
    return res.status(500).json({ error: "Could not load the support inbox." });
  }
};

exports.resolveTicket = async (req, res) => {
  const { id } = req.params;
  const { resolution } = req.body || {};
  if (!/^[1-9][0-9]*$/.test(id) || Number(id) > 2_147_483_647) {
    return res.status(400).json({ error: "Invalid ticket ID." });
  }
  if (resolution != null && (typeof resolution !== "string" || resolution.trim().length > 500)) {
    return res.status(400).json({ error: "Keep the resolution note to 500 characters or fewer." });
  }

  try {
    const [, updated] = await SupportTicket.update({
      status: "RESOLVED",
      resolution: resolution?.trim() || null,
      resolvedAt: new Date(),
    }, { where: { id, status: "OPEN" }, returning: true });
    const ticket = updated[0] || await SupportTicket.findByPk(id);
    if (!ticket) return res.status(404).json({ error: "Support request not found." });
    return res.json({ data: ticket });
  } catch (err) {
    console.error("Failed to resolve support ticket:", err);
    return res.status(500).json({ error: "Could not resolve the support request." });
  }
};
