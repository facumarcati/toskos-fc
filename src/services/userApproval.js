import mongoose from "mongoose";
import User from "../models/user.model.js";
import Player from "../models/player.model.js";

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function approveUserWithPlayer(userId, playerId) {
  if (!mongoose.isObjectIdOrHexString(userId)) throw failure(400, "Usuario inválido");
  if (!mongoose.isObjectIdOrHexString(playerId)) throw failure(400, "Seleccioná un jugador para aprobar la cuenta");
  const [user, player] = await Promise.all([User.findById(userId), Player.findById(playerId)]);
  if (!user) throw failure(404, "Usuario no encontrado");
  if (!player || player.name === "E/C") throw failure(400, "Seleccioná un jugador válido");
  if (user.approved) {
    if (String(user.player) === String(player._id)) return user;
    throw failure(409, "La cuenta ya fue aprobada con otro jugador");
  }
  if (await User.exists({ player: player._id, approved: true, _id: { $ne: user._id } })) {
    throw failure(409, "Ese jugador ya tiene una cuenta vinculada");
  }
  // Claim the player's single account slot atomically, even across simultaneous approvals.
  const claimed = await Player.findOneAndUpdate(
    { _id: player._id, $or: [{ user: null }, { user: user._id }] },
    { $set: { user: user._id } }, { new: true },
  );
  if (!claimed) throw failure(409, "Ese jugador ya tiene una cuenta vinculada");

  async function releaseUnusedClaim() {
    if (!await User.exists({ _id: user._id, player: player._id, approved: true })) {
      await Player.updateOne({ _id: player._id, user: user._id }, { $set: { user: null } });
    }
  }
  try {
    const approved = await User.findOneAndUpdate(
      { _id: user._id, approved: false },
      { $set: { player: player._id, approved: true } }, { new: true },
    );
    if (approved) {
      if (user.player && String(user.player) !== String(player._id)) {
        await Player.updateOne({ _id: user.player, user: user._id }, { $set: { user: null } });
      }
      return approved;
    }
    const latest = await User.findById(user._id);
    if (latest?.approved && String(latest.player) === String(player._id)) return latest;
    throw failure(409, "La cuenta cambió mientras la aprobabas. Actualizá la página e intentá de nuevo.");
  } catch (error) {
    await releaseUnusedClaim();
    throw error;
  }
}
