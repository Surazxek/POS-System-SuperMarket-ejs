import express from "express";
import sqlite3 from "sqlite3";
import session from "express-session";
import multer from "multer";
import path from "path";
import {
  redirectLogin,
  redirectDashboard,
  redirectSuperAdmin,
} from "./middleware/auth.js";

const app = express();
const db = new sqlite3.Database("./database.db");

// Multer Setup for Photos
const storage = multer.diskStorage({
  destination: "./public/uploads/",
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  },
});
const upload = multer({ storage });

app.set("view engine", "ejs");
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(
  session({
    secret: "pos-secret-key",
    resave: false,
    saveUninitialized: false,
  }),
);

// --- AUTH ROUTES ---
// Helper to check admin roles
const isAdmin = (req) => {
  return (
    req.session &&
    (req.session.role === "superadmin" || req.session.role === "admin")
  );
};

app.get("/signup", redirectDashboard, (req, res) => res.render("signup"));
app.post("/signup", (req, res) => {
  const { username, password } = req.body;
  db.run(
    "INSERT INTO users (username, password) VALUES (?, ?)",
    [username, password],
    (err) => {
      if (err) return res.send("User already exists.");
      res.redirect("/login");
    },
  );
});

app.get("/login", redirectDashboard, (req, res) => res.render("login"));
app.post("/login", (req, res) => {
  const { username, password } = req.body;
  db.get(
    "SELECT * FROM users WHERE username = ? AND password = ?",
    [username, password],
    (err, user) => {
      if (user) {
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.role = user.role;
        return res.redirect("/");
      }
      res.send("Invalid Credentials.");
    },
  );
});

app.get("/logout", (req, res) =>
  req.session.destroy(() => res.redirect("/login")),
);

app.get("/", redirectLogin, (req, res) => {
  // Initialize cart if not exists
  if (!req.session.cart) {
    req.session.cart = [];
  }
  db.all("SELECT * FROM products WHERE stock > 0", [], (err, products) => {
    res.render("index", {
      products,
      user: req.session.username,
      cart: req.session.cart,
      role: req.session.role,
    });
  });
});

// Add item to cart
app.post("/add-to-cart", redirectLogin, (req, res) => {
  const { product_id, quantity } = req.body;
  if (!req.session.cart) {
    req.session.cart = [];
  }

  // Find if product already in cart
  const cartItem = req.session.cart.find(
    (item) => item.product_id == product_id,
  );

  if (cartItem) {
    cartItem.quantity += parseInt(quantity);
  } else {
    req.session.cart.push({
      product_id: parseInt(product_id),
      quantity: parseInt(quantity),
    });
  }

  res.redirect("/");
});

// Remove item from cart
app.post("/remove-from-cart", redirectLogin, (req, res) => {
  const { product_id } = req.body;
  if (req.session.cart) {
    req.session.cart = req.session.cart.filter(
      (item) => item.product_id != product_id,
    );
  }
  // Redirect back to the page that issued the request (cart or dashboard)
  const back = req.headers.referer || "/cart";
  res.redirect(back);
});

// View cart before checkout
app.get("/cart", redirectLogin, (req, res) => {
  if (!req.session.cart || req.session.cart.length === 0) {
    // If cart is empty, redirect back to dashboard
    return res.redirect("/");
  }

  // Fetch all products and available categories for admin quick-add
  db.all("SELECT * FROM products", [], (err, allProducts) => {
    db.all(
      "SELECT name FROM categories ORDER BY name",
      [],
      (catErr, categoriesRows) => {
        const categories = (categoriesRows || []).map((c) => c.name);

        const cartItems = req.session.cart.map((cartItem) => {
          const product = allProducts.find((p) => p.id == cartItem.product_id);
          return {
            ...product,
            quantityInCart: cartItem.quantity,
            subtotal: product.price * cartItem.quantity,
          };
        });

        const totalAmount = cartItems.reduce(
          (sum, item) => sum + item.subtotal,
          0,
        );

        res.render("cart", {
          cartItems,
          totalAmount,
          user: req.session.username,
          itemCount: req.session.cart.length,
          role: req.session.role,
          categories,
        });
      },
    );
  });
});

// Checkout - process all cart items
app.post("/checkout", redirectLogin, (req, res) => {
  const { buyerName } = req.body;

  if (!buyerName || buyerName.trim() === "") {
    return res.send('Please enter buyer name. <a href="/cart">← Go back</a>');
  }

  if (!req.session.cart || req.session.cart.length === 0) {
    return res.send("Cart is empty!");
  }

  // Get all products and verify stock
  db.all("SELECT * FROM products", [], (err, allProducts) => {
    const cartItems = req.session.cart.map((cartItem) => {
      const product = allProducts.find((p) => p.id == cartItem.product_id);
      if (!product) {
        throw new Error("Product not found");
      }
      if (product.stock < cartItem.quantity) {
        throw new Error(`Insufficient stock for ${product.name}`);
      }
      return {
        ...product,
        quantityInCart: cartItem.quantity,
        subtotal: product.price * cartItem.quantity,
      };
    });

    const totalSubtotal = cartItems.reduce(
      (sum, item) => sum + item.subtotal,
      0,
    );

    // Update stock for all products
    cartItems.forEach((item) => {
      db.run(
        "UPDATE products SET stock = stock - ? WHERE id = ?",
        [item.quantityInCart, item.id],
        (err) => {
          if (err) console.error("Error updating stock:", err);
        },
      );
    });

    // Save transaction to database
    const itemsJson = JSON.stringify(
      cartItems.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        quantityInCart: item.quantityInCart,
        subtotal: item.subtotal,
      })),
    );

    db.run(
      "INSERT INTO sales_transactions (cashier, buyer_name, items_json, subtotal, discount, final_price) VALUES (?, ?, ?, ?, ?, ?)",
      [
        req.session.username,
        buyerName.trim(),
        itemsJson,
        totalSubtotal,
        0,
        totalSubtotal,
      ],
      (err) => {
        if (err) console.error("Error saving transaction:", err);
      },
    );

    // Clear cart and show receipt
    req.session.cart = [];

    res.render("receipt", {
      cartItems,
      subtotal: totalSubtotal,
      discount: 0,
      finalPrice: totalSubtotal,
      user: req.session.username,
      buyerName: buyerName.trim(),
      date: new Date().toLocaleDateString(),
      time: new Date().toLocaleTimeString(),
    });
  });
});

app.get("/inventory", redirectLogin, (req, res) => {
  const { category } = req.query;
  let query = "SELECT * FROM products";
  let params = [];

  if (category && category !== "all") {
    query += " WHERE category = ?";
    params.push(category);
  }

  query += " ORDER BY category, name";

  db.all(query, params, (err, products) => {
    // Prefer to load categories from categories table if present
    db.all(
      "SELECT name FROM categories ORDER BY name",
      [],
      (catErr, categoriesRows) => {
        if (catErr || !categoriesRows || categoriesRows.length === 0) {
          db.all(
            "SELECT DISTINCT category FROM products ORDER BY category",
            [],
            (err, categories) => {
              res.render("inventory", {
                products,
                categories: categories || [],
                selectedCategory: category || "all",
                user: req.session.username,
                role: req.session.role,
              });
            },
          );
        } else {
          res.render("inventory", {
            products,
            categories: categoriesRows || [],
            selectedCategory: category || "all",
            user: req.session.username,
            role: req.session.role,
          });
        }
      },
    );
  });
});

// ADMIN: Delete product
app.post("/admin/product/delete", redirectSuperAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM products WHERE id = ?", [id], (err) => {
    res.redirect(req.headers.referer || "/inventory");
  });
});

// ADMIN: Edit product form
app.get("/admin/product/edit/:id", redirectSuperAdmin, (req, res) => {
  const { id } = req.params;
  db.get("SELECT * FROM products WHERE id = ?", [id], (err, product) => {
    if (err || !product) return res.redirect("/inventory");
    db.all(
      "SELECT name FROM categories ORDER BY name",
      [],
      (catErr, categoriesRows) => {
        const categories = (categoriesRows || []).map(
          (c) => c.name || c.category,
        );
        res.render("edit-product", {
          product,
          categories,
          user: req.session.username,
        });
      },
    );
  });
});

// ADMIN: Update product
app.post(
  "/admin/product/update",
  redirectSuperAdmin,
  upload.single("image"),
  (req, res) => {
    const { id, name, price, stock, category } = req.body;
    db.get("SELECT * FROM products WHERE id = ?", [id], (err, existing) => {
      if (err || !existing) return res.redirect("/inventory");
      const imgName = req.file
        ? req.file.filename
        : existing.image || "default.png";
      db.run(
        "UPDATE products SET name = ?, price = ?, stock = ?, category = ?, image = ? WHERE id = ?",
        [name, price, stock, category || "Other", imgName, id],
        (updateErr) => {
          res.redirect("/inventory");
        },
      );
    });
  },
);

// ADMIN: Users management
app.get("/admin/users", redirectSuperAdmin, (req, res) => {
  db.all(
    "SELECT id, username, role FROM users ORDER BY username",
    [],
    (err, users) => {
      res.render("admin-users", {
        users: users || [],
        user: req.session.username,
      });
    },
  );
});

app.post("/admin/users/create", redirectSuperAdmin, (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) return res.redirect("/admin/users");
  db.run(
    "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
    [username.trim(), password, role || "cashier"],
    (err) => {
      res.redirect("/admin/users");
    },
  );
});

app.post("/admin/users/change-password", redirectSuperAdmin, (req, res) => {
  const { id, password } = req.body;
  if (!id || !password) return res.redirect("/admin/users");
  db.run(
    "UPDATE users SET password = ? WHERE id = ?",
    [password, id],
    (err) => {
      res.redirect("/admin/users");
    },
  );
});
// ADMIN: Delete user (superadmin only)
app.post("/admin/users/delete", redirectSuperAdmin, (req, res) => {
  const { id } = req.body;
  if (!id) return res.redirect("/admin/users");

  // Prevent deleting the main superadmin or the currently logged-in user
  db.get(
    "SELECT id, username FROM users WHERE id = ?",
    [id],
    (err, userRow) => {
      if (err || !userRow) return res.redirect("/admin/users");
      if (
        userRow.username === "superadmin" ||
        userRow.id === req.session.userId
      ) {
        return res.redirect("/admin/users");
      }
      db.run("DELETE FROM users WHERE id = ?", [id], (delErr) => {
        res.redirect("/admin/users");
      });
    },
  );
});

app.post("/add-product", redirectLogin, upload.single("image"), (req, res) => {
  if (!isAdmin(req)) {
    return res
      .status(403)
      .send(
        "<h2>❌ Forbidden</h2><p>Only admins can add products.</p><a href='/'>← Back</a>",
      );
  }

  const { name, price, stock, category } = req.body;
  const imgName = req.file ? req.file.filename : "default.png";
  db.run(
    "INSERT INTO products (name, price, stock, image, category) VALUES (?, ?, ?, ?, ?)",
    [name, price, stock, imgName, category || "Other"],
    () => {
      const redirectTo =
        req.body.redirectTo || req.headers.referer || "/inventory";
      res.redirect(redirectTo);
    },
  );
});

// Add category route
app.post("/add-category", redirectLogin, (req, res) => {
  if (!isAdmin(req)) {
    return res
      .status(403)
      .send(
        "<h2>❌ Forbidden</h2><p>Only admins can add categories.</p><a href='/'>← Back</a>",
      );
  }

  const { name } = req.body;
  if (!name || name.trim() === "") {
    return res.redirect(req.headers.referer || "/inventory");
  }

  db.run(
    "INSERT OR IGNORE INTO categories (name) VALUES (?)",
    [name.trim()],
    (err) => {
      res.redirect(req.headers.referer || "/inventory");
    },
  );
});

// Sales Records Route
app.get("/sales-records", redirectSuperAdmin, (req, res) => {
  const { filterType = "all", year, month, day } = req.query;

  let query = "SELECT * FROM sales_transactions";
  let params = [];

  if (filterType === "day" && year && month && day) {
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    query += " WHERE DATE(transaction_date) = ?";
    params.push(dateStr);
  } else if (filterType === "month" && year && month) {
    const monthStr = `${year}-${String(month).padStart(2, "0")}`;
    query += " WHERE strftime('%Y-%m', transaction_date) = ?";
    params.push(monthStr);
  } else if (filterType === "year" && year) {
    query += " WHERE strftime('%Y', transaction_date) = ?";
    params.push(year);
  }

  query += " ORDER BY transaction_date DESC";

  db.all(query, params, (err, transactions) => {
    if (err) {
      console.error("Error fetching transactions:", err);
      return res.send("Error loading sales records");
    }

    // Parse JSON items and calculate totals
    const parsedTransactions = transactions.map((tx) => ({
      ...tx,
      items: JSON.parse(tx.items_json),
    }));

    const totalSales = parsedTransactions.reduce(
      (sum, tx) => sum + tx.final_price,
      0,
    );
    const totalDiscount = parsedTransactions.reduce(
      (sum, tx) => sum + tx.discount,
      0,
    );
    const totalItems = parsedTransactions.reduce((sum, tx) => {
      const items = JSON.parse(tx.items_json);
      return (
        sum + items.reduce((itemSum, item) => itemSum + item.quantityInCart, 0)
      );
    }, 0);

    // Get unique years for filter
    db.all(
      "SELECT DISTINCT strftime('%Y', transaction_date) as year FROM sales_transactions ORDER BY year DESC",
      [],
      (err, years) => {
        res.render("sales-records", {
          transactions: parsedTransactions,
          totalSales,
          totalDiscount,
          totalItems,
          transactionCount: parsedTransactions.length,
          filterType,
          selectedYear: year,
          selectedMonth: month,
          selectedDay: day,
          years: years || [],
          user: req.session.username,
        });
      },
    );
  });
});

// Get months for a specific year (AJAX)
app.get("/api/months", redirectSuperAdmin, (req, res) => {
  const { year } = req.query;
  db.all(
    "SELECT DISTINCT strftime('%m', transaction_date) as month FROM sales_transactions WHERE strftime('%Y', transaction_date) = ? ORDER BY month",
    [year],
    (err, months) => {
      res.json(months || []);
    },
  );
});

// Get days for specific year and month (AJAX)
app.get("/api/days", redirectSuperAdmin, (req, res) => {
  const { year, month } = req.query;
  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  db.all(
    "SELECT DISTINCT strftime('%d', transaction_date) as day FROM sales_transactions WHERE strftime('%Y-%m', transaction_date) = ? ORDER BY day",
    [monthStr],
    (err, days) => {
      res.json(days || []);
    },
  );
});

// Get products by category (AJAX)
app.get("/api/products-by-category", redirectLogin, (req, res) => {
  const { category } = req.query;
  let query = "SELECT * FROM products";
  let params = [];

  if (category && category !== "all") {
    query += " WHERE category = ?";
    params.push(category);
  }

  query += " ORDER BY name";

  db.all(query, params, (err, products) => {
    res.json(products || []);
  });
});

app.listen(3000, () => console.log("POS running at http://localhost:3000"));
