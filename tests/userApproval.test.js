import assert from "node:assert/strict";
import { mock, test } from "node:test";
import User from "../src/models/user.model.js";
import Player from "../src/models/player.model.js";
import { approveUserWithPlayer } from "../src/services/userApproval.js";
import authRouter from "../src/routes/auth.route.js";
import adminRouter from "../src/routes/admin.route.js";

const uid = "000000000000000000000001";
const otherId = "000000000000000000000002";
const pid = "000000000000000000000010";
const oldPid = "000000000000000000000011";
function fixture() {
  const users = new Map([uid, otherId].map((_id) => [_id, { _id, username: _id, approved: false }]));
  const players = new Map([[pid, { _id: pid, name: "Facu", user: null }], [oldPid, { _id: oldPid, name: "Manu", user: null }]]);
  mock.method(User, "findById", async (id) => { const value = users.get(String(id)); return value && { ...value }; });
  mock.method(Player, "findById", async (id) => { const value = players.get(String(id)); return value && { ...value }; });
  mock.method(User, "exists", async (filter) => [...users.values()].some((user) => user.player === filter.player && user.approved
    && (typeof filter._id === "object" ? user._id !== filter._id.$ne : user._id === filter._id)));
  mock.method(Player, "findOneAndUpdate", async (filter, update) => {
    const player = players.get(String(filter._id));
    if (!player || (player.user && player.user !== update.$set.user)) return null;
    Object.assign(player, update.$set);
    return { ...player };
  });
  mock.method(Player, "updateOne", async (filter, update) => {
    const player = players.get(String(filter._id));
    if (player?.user === filter.user) Object.assign(player, update.$set);
  });
  mock.method(User, "findOneAndUpdate", async (filter, update) => {
    const user = users.get(String(filter._id));
    if (!user || user.approved) return null;
    Object.assign(user, update.$set);
    return { ...user };
  });
  return { users, players };
}

test("approval requires an explicit valid player and leaves pending accounts untouched on invalid choices", async () => {
  const { users, players } = fixture();
  try {
    for (const choice of [undefined, "", "not-an-id", "000000000000000000000099"]) {
      await assert.rejects(approveUserWithPlayer(uid, choice), (e) => e.status === 400);
    }
    players.get(pid).name = "E/C";
    await assert.rejects(approveUserWithPlayer(uid, pid), (e) => e.status === 400);
    assert.equal(users.get(uid).approved, false);
    assert.equal(users.get(uid).player, undefined);
  } finally { mock.restoreAll(); }
});

test("simultaneous approvals cannot give the same player to two accounts", async () => {
  const { users, players } = fixture();
  try {
    const results = await Promise.allSettled([approveUserWithPlayer(uid, pid), approveUserWithPlayer(otherId, pid)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.find((r) => r.status === "rejected").reason.status, 409);
    const approved = [...users.values()].filter((u) => u.approved);
    assert.equal(approved.length, 1);
    assert.equal(approved[0].player, pid);
    assert.equal(players.get(pid).user, approved[0]._id);
    const repeated = await approveUserWithPlayer(approved[0]._id, pid);
    assert.equal(repeated.player, pid);
  } finally { mock.restoreAll(); }
});

test("existing approved links are protected and failed approvals release the unused claim", async () => {
  const { users, players } = fixture();
  try {
    Object.assign(users.get(otherId), { approved: true, player: pid });
    await assert.rejects(approveUserWithPlayer(uid, pid), (e) => e.status === 409);
    assert.equal(players.get(pid).user, null);
    mock.method(User, "findOneAndUpdate", async () => { throw new Error("Database write failed"); });
    await assert.rejects(approveUserWithPlayer(uid, oldPid), /Database write failed/);
    assert.equal(users.get(uid).approved, false);
    assert.equal(players.get(oldPid).user, null);
  } finally { mock.restoreAll(); }
});

test("simultaneous choices for one account keep only the winning player's claim", async () => {
  const { users, players } = fixture();
  try {
    const results = await Promise.allSettled([approveUserWithPlayer(uid, pid), approveUserWithPlayer(uid, oldPid)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const chosen = users.get(uid).player;
    assert.equal(players.get(chosen).user, uid);
    assert.equal(players.get(chosen === pid ? oldPid : pid).user, null);
  } finally { mock.restoreAll(); }
});

test("deleting a legacy pending claim does not unlink the actual owner", async () => {
  const { users, players } = fixture();
  mock.method(User, "findByIdAndDelete", async (id) => users.delete(id));
  try {
    users.get(uid).player = pid;
    players.get(pid).user = otherId;
    const handler = adminRouter.stack.find((r) => r.route?.path === "/users/:id/delete").route.stack.at(-1).handle;
    await handler({ params: { id: uid } }, { redirect() {} });
    assert.equal(users.has(uid), false);
    assert.equal(players.get(pid).user, otherId);
  } finally { mock.restoreAll(); }
});

test("reapproving a disabled account with a different player releases only its old link", async () => {
  const { users, players } = fixture();
  try {
    users.get(uid).player = oldPid;
    players.get(oldPid).user = uid;
    await approveUserWithPlayer(uid, pid);
    assert.equal(users.get(uid).player, pid);
    assert.equal(players.get(oldPid).user, null);
    assert.equal(players.get(pid).user, uid);
  } finally { mock.restoreAll(); }
});

test("registration ignores supplied player and approval fields and creates a pending unassigned account", async () => {
  let created;
  mock.method(User, "findOne", async () => null);
  mock.method(User, "create", async (value) => { created = value; return value; });
  try {
    const handler = authRouter.stack.find((r) => r.route?.path === "/register").route.stack[0].handle;
    let response;
    const res = { status() { return this; }, json(value) { response = value; } };
    await handler({ body: { username: " nuevo ", password: "test-password", playerId: pid, player: pid, approved: true, role: "admin" } }, res);
    assert.equal(response.success, true);
    assert.deepEqual(created, { username: "nuevo", password: "test-password", approved: false });
  } finally { mock.restoreAll(); }
});

test("approval and account toggles require admin access", () => {
  for (const path of ["/users/:id/approve", "/users/:id/toggle"]) {
    const guard = adminRouter.stack.find((r) => r.route?.path === path).route.stack[0].handle;
    let code;
    let continued = false;
    guard({ session: { role: "user" } }, { status(value) { code = value; return this; }, render() {} }, () => { continued = true; });
    assert.equal(code, 403);
    assert.equal(continued, false);
  }
});
