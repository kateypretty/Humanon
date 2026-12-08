const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const SupportTicket = sequelize.define("SupportTicket", {
  subject: { type: DataTypes.STRING(120), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false },
  status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "OPEN" },
  resolution: { type: DataTypes.STRING(500), allowNull: true },
  resolvedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  indexes: [{ fields: ["studentId", "id"] }, { fields: ["status", "id"] }],
});

module.exports = SupportTicket;
