export const redirectLogin = (req, res, next) => {
  if (!req.session.userId) {
    res.redirect("/login");
  } else {
    next();
  }
};

export const redirectDashboard = (req, res, next) => {
  if (req.session.userId) {
    res.redirect("/");
  } else {
    next();
  }
};

export const redirectSuperAdmin = (req, res, next) => {
  if (!req.session.userId) {
    return res.redirect("/login");
  }
  if (req.session.role !== "superadmin") {
    return res
      .status(403)
      .send(
        '<h2>❌ Access Denied</h2><p>Only Super Admins can view sales records.</p><a href="/">← Back to Dashboard</a>',
      );
  }
  next();
};
