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
  assert.deepEqual(getRecordStreaks([], roster), { streakMinimums: { results: 1, attendance: 1 }, topWinningStreaks: [], topLosingStreaks: [], currentWinningStreaks: [], currentLosingStreaks: [], topAttendanceStreaks: [], currentAttendanceStreaks: [] });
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
  assert.equal(getRecordStreaks(games.slice(0, 1), players).currentWinningStreaks[0].count, 1);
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

test("attendance counts wins, draws and losses, but an absence breaks it and only three or more qualify as current", () => {
  const games = [
    game(1, 3, 1, [[0, "A"]]), game(2, 1, 1, [[0, "A"]]), game(3, 0, 2, [[0, "A"]]),
    game(4, 3, 1, [[0, "A"]]), game(5, 2, 1, [[0, "A"]]),
    game(6, 3, 1, [[1, "A"]]),
    game(7, 2, 1, [[0, "A"], [1, "A"], [2, "B"]]),
    game(8, 2, 2, [[0, "A"], [1, "B"], [2, "A"]]),
    game(9, 1, 3, [[0, "A"], [1, "B"]]),
    game(10, 4, 1, [[2, "A"]], { matchType: "friendly" }),
  ];
  const result = getRecordStreaks(games.reverse(), players);
  const best = result.topAttendanceStreaks.find((p) => p.name === "Facu");
  assert.equal(best.count, 5);
  assert.equal(best.startDate.getUTCDate(), 1);
  assert.equal(best.endDate.getUTCDate(), 5);
  assert.equal(best.ongoing, false);
  const current = result.currentAttendanceStreaks.find((p) => p.name === "Facu");
  assert.equal(current.count, 3);
  assert.equal(current.startDate.getUTCDate(), 7);
  assert.equal(current.endDate.getUTCDate(), 9);
  assert.equal(result.currentAttendanceStreaks[0].name, "Manu");
  assert.equal(result.currentAttendanceStreaks[0].count, 4);
  assert.ok(!result.currentAttendanceStreaks.some((p) => p.name === "Javi"));
  const afterAbsence = getRecordStreaks([...games, game(11, 3, 1, [[2, "A"]])], players);
  assert.equal(afterAbsence.currentAttendanceStreaks.length, 0, "Missing the latest official match ends the current attendance streak");
});

test("attendance skips duplicates and own-goal-only entries and keeps all eligible current players for show more", () => {
  const roster = [...Array.from({ length: 5 }, (_, i) => ({ _id: `p${i}`, name: `Jugador ${i}` })),
    { _id: "guest", name: "Invitado", guest: true }, { _id: "ec", name: "E/C" }];
  const entries = roster.map((p) => [p._id, "A"]);
  const games = [1, 2, 3].map((day) => game(day, 3, 1, entries));
  games[0].players.push({ player: "p0", team: "A" });
  games[1].players.find((p) => p.player === "p4").ownGoalScorer = "p0";
  const result = getRecordStreaks(games, roster);
  assert.equal(result.topAttendanceStreaks.length, 3);
  assert.equal(result.currentAttendanceStreaks.length, 4);
  assert.ok(result.currentAttendanceStreaks.every((p) => p.count === 3));
  assert.ok(!result.currentAttendanceStreaks.some((p) => ["guest", "ec", "p4"].includes(p.playerId)));
});

test("attendance can span years in all-seasons records and historical closing lists do not say ongoing", () => {
  const games = [
    game(1, 1, 0, [[0, "A"]], { date: new Date("2025-12-30T15:00:00Z") }),
    game(2, 2, 2, [[0, "A"]]), game(3, 0, 1, [[0, "A"]]),
  ];
  const result = getRecordStreaks(games, players, { showOngoing: false });
  assert.equal(result.topAttendanceStreaks[0].count, 3);
  assert.equal(result.currentAttendanceStreaks[0].startDate.getUTCFullYear(), 2025);
  assert.equal(result.currentAttendanceStreaks[0].ongoing, false);
  assert.equal(getRecordStreaks(games.slice(1), players).currentAttendanceStreaks[0].count, 2);
});

test("early-season minimums grow with official club matches and do not relax later for individual players", () => {
  const games = [
    game(1, 2, 1, [[0, "A"], [1, "B"]]),
    game(2, 2, 1, [[0, "A"], [1, "B"], [2, "A"]]),
    game(3, 1, 2, [[0, "A"], [1, "B"], [2, "A"]]),
  ];
  const first = getRecordStreaks(games.slice(0, 1), players);
  assert.deepEqual(first.streakMinimums, { results: 1, attendance: 1 });
  assert.equal(first.currentWinningStreaks[0].count, 1);
  assert.equal(first.currentLosingStreaks[0].count, 1);
  assert.equal(first.currentAttendanceStreaks.length, 2);
  const second = getRecordStreaks(games.slice(0, 2), players);
  assert.deepEqual(second.streakMinimums, { results: 2, attendance: 2 });
  assert.ok(!second.currentWinningStreaks.some((p) => p.name === "Javi"));
  assert.ok(!second.currentAttendanceStreaks.some((p) => p.name === "Javi"));
  const third = getRecordStreaks(games, players);
  assert.deepEqual(third.streakMinimums, { results: 2, attendance: 3 });
  assert.equal(third.currentWinningStreaks.length, 0);
  assert.equal(third.currentLosingStreaks.length, 0);
  assert.equal(third.currentAttendanceStreaks.length, 2);
  const friendly = game(4, 2, 1, [[0, "A"]], { matchType: "friendly" });
  assert.deepEqual(getRecordStreaks([games[0], friendly], players).streakMinimums, first.streakMinimums);
});
