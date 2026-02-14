import sqlite3 from "sqlite3";
const db = new sqlite3.Database("./database.db");

db.all("SELECT id, username, password, role FROM users", [], (err, rows) => {
  if (err) {
    console.error("Error reading users:", err);
    process.exit(1);
  }
  console.log("USERS:");
  rows.forEach((r) => console.log(r));
  db.close();
});
