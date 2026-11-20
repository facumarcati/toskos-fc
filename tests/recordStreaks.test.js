import assert from "node:assert/strict";
import { test } from "node:test";
import { getRecordStreaks } from "../src/services/recordStreaks.js";

const players = ["Facu", "Manu", "Javi", "Seba"].map((name, i) => ({ _id: String(i), name }));
function game(day, teamA, teamB, entries, extra = {}) {
  return { _id: String(day), date: new Date(`2026-01-${String(day).padStart(2, "0")}T15:00:00Z`), teamA, teamB,
    players: entries.map(([id, team]) => ({ player: String(id), team })), ...extra };
}

test("streaks follow each player's team, skip absences and friendlies, and stop at draws", () => {
  const games = [
    game(1, 4, 1, [[0, "A"], [1, "B"]]),
    game(2, 0, 2, [[2, "B"]]),
    game(3, 1, 5, [[0, "B"], [1, "A"]]),
    game(4, 1, 1, [[0, "A"], [1, "B"]], { matchType: "friendly" }),
    game(5, 3, 0, [[0, "A"], [1, "B"]]),
    game(6, 2, 2, [[0, "A"], [1, "B"]]),
    game(7, 1, 0, [[0, "A"], [1, "B"]]),
  ];
  const result = getRecordStreaks(games.reverse(), players);
  const win = result.topWinningStreaks.find((p) => p.name === "Facu");
  const loss = result.topLosingStreaks.find((p) => p.name === "Manu");
  assert.equal(win.count, 3);
  assert.equal(loss.count, 3);
  assert.equal(win.startDate.getUTCDate(), 1);
  assert.equal(win.endDate.getUTCDate(), 5);
  assert.equal(win.ongoing, false);
  assert.equal(loss.ongoing, false);
});

test("top three keeps each player's best, chooses the latest tied range and marks ongoing records", () => {
  const games = [game(1, 2, 0, [[0, "A"]]), game(2, 1, 1, [[0, "A"]]),
    game(3, 3, 1, players.map((p) => [p._id, "A"]))];
  const result = getRecordStreaks(games, players);
  assert.equal(result.topWinningStreaks.length, 3);
  assert.equal(new Set(result.topWinningStreaks.map((p) => p.playerId)).size, 3);
  const facu = result.topWinningStreaks.find((p) => p.name === "Facu");
  assert.equal(facu.startDate.getUTCDate(), 3);
  assert.equal(facu.ongoing, true);
  assert.ok(getRecordStreaks(games, players, { showOngoing: false }).topWinningStreaks.every((p) => !p.ongoing));
});

test("streaks exclude guests, own-goal entries and E/C, and can cross years", () => {
  const roster = [...players, { _id: "guest", name: "Invitado", guest: true }, { _id: "ec", name: "E/C" }];
  const first = game(1, 2, 0, [[0, "A"], ["guest", "A"], ["ec", "A"]], { date: new Date("2025-12-30T15:00:00Z") });
  first.players.push({ player: "1", team: "A", ownGoalScorer: "0" });
  const result = getRecordStreaks([first, game(2, 3, 1, [[0, "A"]])], roster);
  assert.equal(result.topWinningStreaks.length, 1);
  assert.equal(result.topWinningStreaks[0].count, 2);
  assert.deepEqual(getRecordStreaks([], roster), { topWinningStreaks: [], topLosingStreaks: [], currentWinningStreaks: [], currentLosingStreaks: [] });
});

test("current streaks use the latest sequence rather than a player's personal best and require two results", () => {
  const games = [
    game(1, 2, 0, [[0, "A"]]), game(2, 2, 0, [[0, "A"]]), game(3, 2, 0, [[0, "A"]]),
    game(4, 1, 1, [[0, "A"]]),
    game(5, 2, 0, [[0, "A"], [1, "B"], [2, "A"], [3, "A"]]),
    game(6, 3, 0, [[0, "A"], [1, "B"], [2, "A"], [3, "A"]]),
    game(7, 1, 1, [[3, "A"]]),
    game(8, 0, 3, [[0, "A"]], { matchType: "friendly" }),
  ];
  const result = getRecordStreaks(games, players);
  assert.equal(result.topWinningStreaks.find((p) => p.name === "Facu").count, 3);
  assert.equal(result.currentWinningStreaks.find((p) => p.name === "Facu").count, 2);
  assert.equal(result.currentWinningStreaks.find((p) => p.name === "Facu").startDate.getUTCDate(), 5);
  assert.ok(result.currentWinningStreaks.some((p) => p.name === "Javi"), "Absence does not break the current sequence");
  assert.ok(!result.currentWinningStreaks.some((p) => p.name === "Seba"), "Draw breaks the current sequence");
  assert.equal(result.currentLosingStreaks[0].name, "Manu");
  assert.equal(result.currentLosingStreaks[0].count, 2);
  assert.equal(getRecordStreaks(games.slice(0, 1), players).currentWinningStreaks.length, 0);
});

test("current lists retain all qualifying players while historical records remain top three", () => {
  const roster = Array.from({ length: 5 }, (_, i) => ({ _id: `p${i}`, name: `Jugador ${i}` }));
  const entries = roster.map((p) => [p._id, "A"]);
  const games = [game(1, 2, 0, entries), game(2, 3, 1, entries)];
  const result = getRecordStreaks(games, roster, { showOngoing: false });
  assert.equal(result.topWinningStreaks.length, 3);
  assert.equal(result.currentWinningStreaks.length, 5);
  assert.ok(result.currentWinningStreaks.every((p) => p.count === 2 && !p.ongoing));
});
