import sqlite3 from "sqlite3";

const db = new sqlite3.Database("./database.db");

db.serialize(() => {
  // Users Table
  db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT DEFAULT 'cashier'
    )`);

  // Try to add role column to existing table (ignore if already exists)
  db.run(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'cashier'`, (err) => {
    // Ignore if column already exists
  });

  // Try to add buyer_name column to sales_transactions (ignore if already exists)
  db.run(`ALTER TABLE sales_transactions ADD COLUMN buyer_name TEXT`, (err) => {
    // Ignore if column already exists
  });

  // Products Table
  db.run(`CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        price REAL,
        stock INTEGER,
        image TEXT,
      category TEXT DEFAULT 'Other'
    )`);

  // Add category column to existing table (ignore if already exists)
  db.run(
    `ALTER TABLE products ADD COLUMN category TEXT DEFAULT 'Other'`,
    (err) => {
      // Ignore if column already exists
    },
  );

  // Sales Transactions Table
  db.run(`CREATE TABLE IF NOT EXISTS sales_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cashier TEXT,        buyer_name TEXT,        items_json TEXT,
        subtotal REAL,
        discount REAL,
        final_price REAL,
        transaction_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

  // Categories Table (optional separate table to manage categories)
  db.run(`CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE
    )`);

  // Insert a few default categories if they don't exist
  db.run("INSERT OR IGNORE INTO categories (name) VALUES (?), (?), (?)", [
    "Other",
    "Food",
    "Drinks",
  ]);

  // Insert default users
  db.run(
    "INSERT OR IGNORE INTO users (username, password, role) VALUES (?, ?, ?)",
    ["superadmin", "superadmin123", "superadmin"],
    (err) => {
      if (err) console.error("Error creating super admin user:", err);
      else
        console.log(
          "Super Admin created (superadmin / superadmin123) - Can view all sales records",
        );
    },
  );

  db.run(
    "INSERT OR IGNORE INTO users (username, password, role) VALUES (?, ?, ?)",
    ["admin", "123", "cashier"],
    (err) => {
      if (err) console.error("Error creating cashier user:", err);
      else console.log("Default cashier user created (admin / 123)");
    },
  );

  console.log("Database & Tables Initialized.");
});
db.close();
