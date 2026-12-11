const sequelize = require("../config/database");
const User = require("./User");
const Subject = require("./Subject");
const Task = require("./Task");
const StudySession = require("./StudySession");
const Announcement = require("./Announcement");
const Notification = require("./Notification");
const AdminActivity = require("./AdminActivity");
const SupportTicket = require("./SupportTicket");
const SupportMessage = require("./SupportMessage");

User.hasMany(Subject, { foreignKey: "userId", onDelete: "CASCADE" });
Subject.belongsTo(User, { foreignKey: "userId" });

User.hasMany(Task, { foreignKey: "userId", onDelete: "CASCADE" });
Task.belongsTo(User, { foreignKey: "userId" });

Subject.hasMany(Task, { foreignKey: "subjectId", onDelete: "SET NULL" });
Task.belongsTo(Subject, { foreignKey: "subjectId" });

User.hasMany(StudySession, { foreignKey: "userId", onDelete: "CASCADE" });
StudySession.belongsTo(User, { foreignKey: "userId" });

Task.hasMany(StudySession, { foreignKey: "taskId", onDelete: "SET NULL" });
StudySession.belongsTo(Task, { foreignKey: "taskId" });

User.hasMany(Announcement, { foreignKey: "createdById", onDelete: "SET NULL" });
Announcement.belongsTo(User, { as: "createdBy", foreignKey: "createdById" });

User.hasMany(Notification, { foreignKey: "userId", onDelete: "CASCADE" });
Notification.belongsTo(User, { foreignKey: "userId" });

Task.hasMany(Notification, { foreignKey: "taskId", onDelete: "CASCADE" });
Notification.belongsTo(Task, { foreignKey: "taskId" });

Announcement.hasMany(Notification, { foreignKey: "announcementId", onDelete: "CASCADE" });
Notification.belongsTo(Announcement, { foreignKey: "announcementId" });

SupportTicket.belongsTo(User, {
  as: "student",
  foreignKey: { name: "studentId", allowNull: false },
  onDelete: "CASCADE",
});

SupportTicket.hasMany(SupportMessage, {
  as: "messages",
  foreignKey: { name: "ticketId", allowNull: false },
  onDelete: "CASCADE",
});
SupportMessage.belongsTo(SupportTicket, {
  foreignKey: { name: "ticketId", allowNull: false },
});
SupportMessage.belongsTo(User, {
  as: "sender",
  foreignKey: { name: "senderId", allowNull: false },
  onDelete: "CASCADE",
});

module.exports = {
  sequelize,
  User,
  Subject,
  Task,
  StudySession,
  Announcement,
  Notification,
  AdminActivity,
  SupportTicket,
  SupportMessage,
};