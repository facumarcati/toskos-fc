import { Router } from "express";
import User from "../models/user.model.js";
import Player from "../models/player.model.js";
import { approveUserWithPlayer } from "../services/userApproval.js";

const router = Router();

// middleware simple para proteger ruta admin
function isAdmin(req, res, next) {
  if (req.session?.role !== "admin") {
    return res.status(403).render("error");
  }

  next();
}

router.get("/users", isAdmin, async (req, res) => {
  const [pendingUsers, approvedUsers, players] = await Promise.all([
    User.find({ approved: false }).populate("player").sort({ username: 1 }).lean(),
    User.find({ approved: true }).populate("player").sort({ username: 1 }).lean(),
    Player.find({ name: { $ne: "E/C" } }).select("name user").sort({ name: 1 }).lean(),
  ]);
  const assigned = new Set(approvedUsers.filter((u) => u.player).map((u) => String(u.player._id)));
  const pending = pendingUsers.map((user) => ({
    ...user,
    availablePlayers: players.filter((player) => !assigned.has(String(player._id))
      && (!player.user || String(player.user) === String(user._id)))
      .map((player) => ({ ...player, selected: String(user.player?._id) === String(player._id) })),
  }));
  res.render("adminUsers", { pendingUsers: pending, approvedUsers });
});

router.post("/users/:id/approve", isAdmin, async (req, res) => {
  try {
    await approveUserWithPlayer(req.params.id, req.body?.playerId);
    res.json({ success: true });
  } catch (error) {
    if (!error.status) console.error("Error approving user", error);
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : "No se pudo aprobar la cuenta. Intentá de nuevo." });
  }
});

router.post("/users/:id/delete", isAdmin, async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).send("Usuario no encontrado");
  }

  if (user.player) {
    await Player.updateOne({ _id: user.player, user: user._id }, { $set: { user: null } });
  }

  await User.findByIdAndDelete(req.params.id);

  res.redirect("/admin/users");
});

router.post("/users/:id/toggle", isAdmin, async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).send("Usuario no encontrado");
  }

  if (!user.approved) return res.status(400).json({ success: false, message: "Asigná un jugador y aprobá la cuenta desde Pendientes de aprobación." });
  user.approved = false;

  await user.save();

  res.json({ success: true });
});

router.post("/users/:id/role", isAdmin, async (req, res) => {
  const { role } = req.body;

  if (!["user", "admin"].includes(role)) {
    return res.status(400).send("Rol invalido");
  }

  await User.findByIdAndUpdate(req.params.id, { role });

  res.json({ success: true });
});

export default router;
