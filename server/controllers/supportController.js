const { Op } = require("sequelize");
const { Notification, SupportTicket, SupportMessage, User, AdminActivity } = require("../models");

const PAGE_SIZE = 25;
const STATUS_FILTERS = new Set(["OPEN", "RESOLVED", "ALL"]);

function validateAttachment(attachment) {
  if (!attachment) return { value: null };
  if (typeof attachment !== "string") return { error: "Invalid photo attachment format." };
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(attachment)) {
    return { error: "Only PNG, JPG, or WEBP images are supported." };
  }
  if (attachment.length > 3 * 1024 * 1024) {
    return { error: "Uploaded photo must be smaller than 2 MB." };
  }
  return { value: attachment };
}

const MESSAGE_INCLUDE = {
  model: SupportMessage,
  as: "messages",
  separate: true,
  order: [["id", "ASC"]],
  include: [{ model: User, as: "sender", attributes: ["id", "name", "firstName", "lastName", "username", "role", "profilePicture"] }],
};

async function listTickets(req, res, where, extraIncludes = [], countWhere = {}) {
  const before = req.query.before === undefined ? null : Number(req.query.before);
  if (before !== null && (!Number.isInteger(before) || before < 1 || before > 2_147_483_647)) {
    return res.status(400).json({ error: "Invalid ticket cursor." });
  }

  const [rows, openCount, resolvedCount, unreadReplyCount] = await Promise.all([
    SupportTicket.findAll({
      where: { ...where, ...(before === null ? {} : { id: { [Op.lt]: before } }) },
      include: [...extraIncludes, MESSAGE_INCLUDE],
      order: [["id", "DESC"]],
      limit: PAGE_SIZE + 1,
    }),
    SupportTicket.count({ where: { ...countWhere, status: "OPEN" } }),
    SupportTicket.count({ where: { ...countWhere, status: "RESOLVED" } }),
    SupportTicket.count({ where: { ...countWhere, hasUnreadAdminReply: true } }),
  ]);

  const data = rows.slice(0, PAGE_SIZE);
  return res.json({
    data,
    nextCursor: rows.length > PAGE_SIZE ? data.at(-1).id : null,
    summary: { openCount, resolvedCount, totalCount: openCount + resolvedCount, unreadReplyCount },
  });
}

exports.getStudentTickets = async (req, res) => {
  const status = req.query.status ?? "ALL";
  if (!STATUS_FILTERS.has(status)) return res.status(400).json({ error: "Invalid ticket status." });
  try {
    const where = { studentId: req.user.id, ...(status === "ALL" ? {} : { status }) };
    return await listTickets(req, res, where, [], { studentId: req.user.id });
  } catch (err) {
    console.error("Failed to load student tickets:", err);
    return res.status(500).json({ error: "Could not load your support requests." });
  }
};

exports.createTicket = async (req, res) => {
  const { subject, description, attachment } = req.body || {};
  if (typeof subject !== "string" || !subject.trim() || subject.trim().length > 120) {
    return res.status(400).json({ error: "Enter a subject between 1 and 120 characters." });
  }
  if (typeof description !== "string" || !description.trim() || description.trim().length > 2000) {
    return res.status(400).json({ error: "Enter a description between 1 and 2,000 characters." });
  }
  const attCheck = validateAttachment(attachment);
  if (attCheck.error) return res.status(400).json({ error: attCheck.error });

  try {
    const ticket = await SupportTicket.create({
      studentId: req.user.id,
      subject: subject.trim(),
      description: description.trim(),
      attachment: attCheck.value,
      hasUnreadAdminReply: false,
    });
    return res.status(201).json({ data: ticket });
  } catch (err) {
    console.error("Failed to create support ticket:", err);
    return res.status(500).json({ error: "Could not submit your support request." });
  }
};

exports.markStudentTicketsSeen = async (req, res) => {
  try {
    const ticketId = Number(req.body?.ticketId);
    const where = { studentId: req.user.id, hasUnreadAdminReply: true };
    if (Number.isInteger(ticketId) && ticketId > 0) where.id = ticketId;
    await SupportTicket.update({ hasUnreadAdminReply: false }, { where });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.replyAsStudent = async (req, res) => {
  const { id } = req.params;
  const { body, attachment } = req.body || {};
  if (!/^[1-9][0-9]*$/.test(id) || Number(id) > 2_147_483_647) {
    return res.status(400).json({ error: "Invalid ticket ID." });
  }
  const cleanBody = String(body || "").trim();
  const attCheck = validateAttachment(attachment);
  if (attCheck.error) return res.status(400).json({ error: attCheck.error });
  if (!cleanBody && !attCheck.value) {
    return res.status(400).json({ error: "Enter a reply message or attach a photo." });
  }
  if (cleanBody.length > 2000) {
    return res.status(400).json({ error: "Reply must be 2,000 characters or fewer." });
  }

  try {
    const ticket = await SupportTicket.findOne({ where: { id, studentId: req.user.id } });
    if (!ticket) return res.status(404).json({ error: "Support request not found." });
    if (ticket.status === "RESOLVED") {
      return res.status(400).json({ error: "This request is already marked resolved." });
    }

    const msg = await SupportMessage.create({
      ticketId: ticket.id,
      senderId: req.user.id,
      senderRole: "STUDENT",
      body: cleanBody || "(Photo attached)",
      attachment: attCheck.value,
    });
    await ticket.update({ hasUnreadAdminReply: false });
    return res.status(201).json({ data: msg });
  } catch (err) {
    console.error("Failed to send student reply:", err);
    return res.status(500).json({ error: "Could not send reply." });
  }
};

exports.getAdminTickets = async (req, res) => {
  const status = req.query.status ?? "OPEN";
  if (!STATUS_FILTERS.has(status)) return res.status(400).json({ error: "Invalid ticket status." });

  try {
    return await listTickets(
      req,
      res,
      status === "ALL" ? {} : { status },
      [{ model: User, as: "student", attributes: ["id", "name", "firstName", "lastName", "username", "email", "profilePicture"] }],
      {}
    );
  } catch (err) {
    console.error("Failed to load support inbox:", err);
    return res.status(500).json({ error: "Could not load the support inbox." });
  }
};

exports.replyAsAdmin = async (req, res) => {
  const { id } = req.params;
  const { body, attachment } = req.body || {};
  if (!/^[1-9][0-9]*$/.test(id) || Number(id) > 2_147_483_647) {
    return res.status(400).json({ error: "Invalid ticket ID." });
  }
  const cleanBody = String(body || "").trim();
  const attCheck = validateAttachment(attachment);
  if (attCheck.error) return res.status(400).json({ error: attCheck.error });
  if (!cleanBody && !attCheck.value) {
    return res.status(400).json({ error: "Enter a reply message or attach a photo." });
  }
  if (cleanBody.length > 2000) {
    return res.status(400).json({ error: "Reply must be 2,000 characters or fewer." });
  }

  try {
    const ticket = await SupportTicket.findByPk(id);
    if (!ticket) return res.status(404).json({ error: "Support request not found." });

    const msg = await SupportMessage.create({
      ticketId: ticket.id,
      senderId: req.user.id,
      senderRole: "ADMIN",
      body: cleanBody || "(Photo attached)",
      attachment: attCheck.value,
    });
    await ticket.update({ hasUnreadAdminReply: true });

    if (ticket.studentId) {
      await Notification.findOrCreate({
        where: { userId: ticket.studentId, dedupeKey: `support-reply-${ticket.id}-${msg.id}` },
        defaults: {
          userId: ticket.studentId,
          dedupeKey: `support-reply-${ticket.id}-${msg.id}`,
          title: `New Support Reply: ${ticket.subject}`,
          message: `Admin replied on request #${ticket.id}: ${cleanBody ? cleanBody.slice(0, 140) : "Sent a photo"}`,
          type: "SUPPORT_REPLY",
        },
      }).catch(() => {});
    }

    const studentUser = ticket.studentId
      ? await User.findByPk(ticket.studentId, { attributes: ["id", "username"] }).catch(() => null)
      : null;
    await AdminActivity.create({
      actorId: req.user.id,
      actorUsername: String(req.user.username || "Administrator").slice(0, 100),
      targetId: ticket.studentId || ticket.id,
      targetUsername: String(studentUser?.username || "student").slice(0, 100),
      action: "SUPPORT_REPLIED",
      previousValue: String(ticket.status || "OPEN").slice(0, 20),
      newValue: "REPLIED",
      reason: `#${ticket.id}: ${ticket.subject}`.slice(0, 500),
    }).catch(() => {});

    return res.status(201).json({ data: msg });
  } catch (err) {
    console.error("Failed to send admin reply:", err);
    return res.status(500).json({ error: "Could not send reply." });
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
      hasUnreadAdminReply: true,
    }, { where: { id, status: "OPEN" }, returning: true });
    const ticket = updated[0] || await SupportTicket.findByPk(id);
    if (!ticket) return res.status(404).json({ error: "Support request not found." });

    if (ticket.studentId) {
      await Notification.findOrCreate({
        where: { userId: ticket.studentId, dedupeKey: `support-resolved-${ticket.id}` },
        defaults: {
          userId: ticket.studentId,
          dedupeKey: `support-resolved-${ticket.id}`,
          title: `Support Resolved: ${ticket.subject}`,
          message: ticket.resolution
            ? `Resolution: ${ticket.resolution}`
            : `Your support request #${ticket.id} has been marked as resolved.`,
          type: "SUPPORT_RESOLVED",
        },
      }).catch(() => {});
    }

    const studentUser = ticket.studentId
      ? await User.findByPk(ticket.studentId, { attributes: ["id", "username"] }).catch(() => null)
      : null;
    await AdminActivity.create({
      actorId: req.user.id,
      actorUsername: String(req.user.username || "Administrator").slice(0, 100),
      targetId: ticket.studentId || ticket.id,
      targetUsername: String(studentUser?.username || "student").slice(0, 100),
      action: "SUPPORT_RESOLVED",
      previousValue: "OPEN",
      newValue: "RESOLVED",
      reason: `#${ticket.id}: ${ticket.resolution || ticket.subject}`.slice(0, 500),
    }).catch(() => {});

    return res.json({ data: ticket });
  } catch (err) {
    console.error("Failed to resolve support ticket:", err);
    return res.status(500).json({ error: "Could not resolve the support request." });
  }
};