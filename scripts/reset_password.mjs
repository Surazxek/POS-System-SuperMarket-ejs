import sqlite3 from "sqlite3";
const db = new sqlite3.Database("./database.db");

const username = "cashier1";
const newPassword = "newpass123";

db.run(
  "UPDATE users SET password = ? WHERE username = ?",
  [newPassword, username],
  function (err) {
    if (err) {
      console.error("Error updating password:", err);
      process.exit(1);
    }
    console.log(
      `Password updated for ${username}. Rows affected: ${this.changes}`,
    );
    db.close();
  },
);
