const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Subject = sequelize.define(
  "Subject",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    code: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "",
    },
    color: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "#4f46e5",
    },
  },
  {
    tableName: "subjects",
    timestamps: true,
  }
);

module.exports = Subject;