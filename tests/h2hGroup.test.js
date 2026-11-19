import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { summarizeGroup } from "../src/services/h2hGroup.js";
import Match from "../src/models/match.model.js";
import Player from "../src/models/player.model.js";
import router from "../src/routes/h2h.route.js";

const players = ["Facu", "Manu", "Javi"].map((name, i) => ({ _id: String(i + 1).padStart(24, "0"), name }));
function match(team, score, extra = {}) {
  return { date: "2026-06-01", teamA: score[0], teamB: score[1], players: players.map((p, i) => ({ player: p._id, team, goals: i + 1, assists: 1 })), ...extra };
}

test("groups require every player on the same team and keep results relative to that team", () => {
  const win = match("B", [1, 3]);
  const draw = match("A", [2, 2]);
  const loss = match("A", [0, 4]);
  const split = match("A", [3, 1]);
  split.players[2].team = "B";
  const missing = match("A", [3, 1]);
  missing.players.pop();
  const ownGoalOnly = match("A", [3, 1]);
  ownGoalOnly.players[2].ownGoalScorer = players[0]._id;
  const stats = summarizeGroup([win, draw, loss, split, missing, ownGoalOnly, match("A", [8, 1], { matchType: "friendly" })], players);
  assert.equal(stats.played, 3);
  assert.deepEqual([stats.wins, stats.draws, stats.losses], [1, 1, 1]);
  assert.deepEqual([stats.goalsFor, stats.goalsAgainst], [5, 7]);
  assert.equal(stats.winrate, "33.3");
  assert.deepEqual(stats.individuals[0], { name: "Javi", goals: 9, assists: 3 });
  assert.equal(summarizeGroup([], players).played, 0);
  assert.equal(summarizeGroup([win], players.slice(0, 1)), null);
});

test("group scorers sort by goals then assists", () => {
  const game = match("A", [10, 2]);
  game.players[0].goals = 3;
  game.players[0].assists = 2;
  game.players[1].goals = 3;
  game.players[1].assists = 4;
  game.players[2].goals = 4;
  game.players[2].assists = 0;
  assert.deepEqual(summarizeGroup([game], players).individuals.map((p) => p.name), ["Javi", "Manu", "Facu"]);
});

test("group route restricts the query to selected players and season and renders AJAX results only", async () => {
  mock.method(Match, "distinct", async () => players.map((p) => p._id));
  mock.method(Player, "find", () => ({ sort() { return this; }, lean: async () => players }));
  let filter;
  mock.method(Match, "find", (value) => {
    filter = value;
    return { lean: async () => [match("B", [1, 3])] };
  });
  try {
    let rendered;
    await router.stack[0].route.stack[0].handle({
      query: { view: "group", season: "2025", groupPlayers: [...players.map((p) => p._id), players[0]._id, "invalid"] },
      get: () => "XMLHttpRequest",
    }, { render: (view, data) => { rendered = { view, data }; } });
    assert.equal(rendered.view, "partials/h2hGroupResults");
    assert.equal(rendered.data.layout, false);
    assert.equal(rendered.data.selectedGroup.length, 3);
    assert.deepEqual(filter["players.player"].$all, players.map((p) => p._id));
    assert.equal(filter.matchType.$ne, "friendly");
    assert.equal(filter.date.$gte.toISOString(), "2025-01-01T00:00:00.000Z");
  } finally {
    mock.restoreAll();
  }
});
