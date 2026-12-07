const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Notification = sequelize.define(
  "Notification",
  {
    dedupeKey: { type: DataTypes.STRING(140), allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT, defaultValue: "" },
    type: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "DUE_SOON" }, // OVERDUE | DUE_SOON | ANNOUNCEMENT | SYSTEM
    isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    isDismissed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    dueDate: { type: DataTypes.DATE, allowNull: true },
  },
  {
    indexes: [{ unique: true, fields: ["userId", "dedupeKey"] }],
  }
);

module.exports = Notification;