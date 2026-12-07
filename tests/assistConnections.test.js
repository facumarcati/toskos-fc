import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { summarizeAssistConnections } from "../src/services/assistConnections.js";
import Match from "../src/models/match.model.js";
import Player from "../src/models/player.model.js";
import router from "../src/routes/h2h.route.js";

const players = ["Manu", "Javi", "Facu"].map((name, i) => ({ _id: String(i + 1).padStart(24, "0"), name }));
const [manu, javi, facu] = players;
const entry = (player, goals, assists, team = "A") => ({ player, goals, assists, team });
const goal = (scorer, assist = "", ownGoal = false) => ({ scorer, assist, ownGoal });
const game = (roster, timeline = []) => ({ players: roster, goalTimeline: timeline });

test("given shares use all assists and the recipient's full season goals, including individual goals", () => {
  const matches = [game([entry(manu, 0, 2), entry(javi, 2, 0), entry(facu, 0, 0)], [goal("Javi", " manu "), goal("Javi", "MANU")]),
    game([entry(manu, 0, 3)]), game([entry(javi, 98, 0)])];
  const stats = summarizeAssistConnections(matches, manu._id);
  assert.deepEqual(stats.rows[0], { id: javi._id, name: "Javi", assists: 2, assistShare: "40.0", goalShare: "2.0" });
  assert.equal(stats.missing, 3);
  assert.equal(stats.missingShare, "60.0");
});

test("received shares distinguish known assists from all goals; unassisted goals are individual", () => {
  const stats = summarizeAssistConnections([
    game([entry(manu, 0, 2), entry(javi, 4, 0), entry(facu, 0, 1)], [goal("Javi", "Manu"), goal("Javi", "Facu"), goal("Javi"), goal("Javi", "Manu")]),
    game([entry(javi, 96, 0)]),
  ], javi._id, "received");
  assert.equal(stats.total, 3);
  assert.equal(stats.goals, 100);
  assert.equal(stats.rows[0].assistShare, "66.7");
  assert.equal(stats.rows[0].goalShare, "2.0");
  assert.equal(stats.missing, 0);
});

test("invalid links, own goals, rivals, self-assists, duplicates exceeding totals and friendlies are excluded", () => {
  const official = game([entry(manu, 1, 1), entry(javi, 1, 0), entry(facu, 2, 0, "B")], [
    goal("Javi", "Manu", true), goal("Facu", "Manu"), goal("Manu", "Manu"), goal("Missing", "Manu"),
    goal("Javi", "Manu"), goal("Javi", "Manu"),
  ]);
  const stats = summarizeAssistConnections([official, { ...official, matchType: "friendly" }], manu._id);
  assert.equal(stats.total, 1);
  assert.equal(stats.detailed, 1);
  assert.equal(stats.rows.length, 1);
  assert.equal(stats.rows[0].goalShare, "100.0");
});

test("empty seasons, individual goals only and absent timelines do not invent received assists", () => {
  assert.deepEqual(summarizeAssistConnections([], javi._id).rows, []);
  const stats = summarizeAssistConnections([game([entry(javi, 3, 0)], [goal("Javi"), goal("Javi"), goal("Javi")])], javi._id, "received");
  assert.equal(stats.total, 0);
  assert.equal(stats.goals, 3);
  assert.equal(stats.missing, 0);
});

test("connections route filters official matches by season and returns an AJAX partial", async () => {
  mock.method(Match, "distinct", async () => players.map((p) => p._id));
  mock.method(Player, "find", () => ({ sort: () => ({ lean: async () => players }) }));
  let filter;
  mock.method(Match, "find", (value) => { filter = value; return { select: () => ({ populate: () => ({ lean: async () => [] }) }) }; });
  const handler = router.stack.find((layer) => layer.route?.path === "/").route.stack[0].handle;
  let rendered;
  try {
    await handler({ query: { view: "connections", player: javi._id, partner: manu._id, season: "2027", direction: "received" }, get: () => "XMLHttpRequest" }, { render: (view, data) => { rendered = { view, data }; } });
    assert.equal(rendered.view, "partials/h2hConnectionsResults");
    assert.equal(rendered.data.layout, false);
    assert.equal(rendered.data.connections.received, true);
    assert.equal(rendered.data.selectedConnectionPartner, manu._id);
    assert.equal(rendered.data.connectionPartnerName, "Manu");
    assert.equal(filter.date.$gte.getUTCFullYear(), 2027);
    assert.deepEqual(filter.matchType, { $ne: "friendly" });
    // Do not filter to the selected player's matches: counterpart season totals matter.
    assert.equal(filter["players.player"], undefined);
    await handler({ query: { view: "connections", player: javi._id, partner: javi._id }, get: () => "" }, { render: (view, data) => { rendered = { view, data }; } });
    assert.equal(rendered.data.selectedConnectionPartner, "");
    await handler({ query: { view: "connections", player: "invalid", season: "all" }, get: () => "" }, { render: (view, data) => { rendered = { view, data }; } });
    assert.equal(rendered.data.connections, null);
  } finally { mock.restoreAll(); }
});

test("optional companion filters rows after calculating season percentages in both directions", () => {
  const matches = [game([entry(manu, 0, 5), entry(javi, 10, 0), entry(facu, 0, 1)],
    [goal("Javi", "Manu"), goal("Javi", "Manu"), goal("Javi", "Facu")])];
  const given = summarizeAssistConnections(matches, manu._id, "given", javi._id);
  assert.equal(given.rows.length, 1);
  assert.equal(given.displayTotal, 2);
  assert.equal(given.total, 5);
  assert.equal(given.rows[0].assistShare, "40.0");
  assert.equal(given.rows[0].goalShare, "20.0");
  assert.equal(given.missing, 0);
  const received = summarizeAssistConnections(matches, javi._id, "received", manu._id);
  assert.equal(received.displayTotal, 2);
  assert.equal(received.rows[0].assistShare, "66.7");
  assert.equal(received.rows[0].goalShare, "20.0");
  const empty = summarizeAssistConnections(matches, manu._id, "given", facu._id);
  assert.equal(empty.displayTotal, 0);
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.total, 5);
});
