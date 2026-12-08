const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AdminActivity = sequelize.define("AdminActivity", {
  // Store account snapshots so historical entries survive username changes.
  actorId: { type: DataTypes.INTEGER, allowNull: false },
  actorUsername: { type: DataTypes.STRING(100), allowNull: false },
  targetId: { type: DataTypes.INTEGER, allowNull: false },
  targetUsername: { type: DataTypes.STRING(100), allowNull: false },
  action: { type: DataTypes.STRING(24), allowNull: false },
  previousValue: { type: DataTypes.STRING(20), allowNull: false },
  newValue: { type: DataTypes.STRING(20), allowNull: false },
  reason: { type: DataTypes.STRING(500), allowNull: true },
}, {
  updatedAt: false,
  indexes: [{ fields: ["createdAt", "id"] }],
});

module.exports = AdminActivity;
