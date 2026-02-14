const sqlite3 = require("sqlite3").verbose();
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
