const express = require("express");
const verifyToken = require("../middleware/authMiddleware");
const requireStudent = require("../middleware/studentMiddleware");
const support = require("../controllers/supportController");

const router = express.Router();
router.use(verifyToken, requireStudent);
router.get("/", support.getStudentTickets);
router.post("/", support.createTicket);
router.patch("/mark-seen", support.markStudentTicketsSeen);
router.post("/:id/reply", support.replyAsStudent);

module.exports = router;