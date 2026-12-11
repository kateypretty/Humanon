const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const SupportMessage = sequelize.define("SupportMessage", {
  senderRole: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "STUDENT" },
  body: { type: DataTypes.TEXT, allowNull: false },
  attachment: { type: DataTypes.TEXT, allowNull: true },
}, {
  indexes: [{ fields: ["ticketId", "id"] }],
});

module.exports = SupportMessage;