import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { getCurrentSeason, getSeasonYears, getCompletedSeasons, getSeasonDateFilter } from "../src/services/seasons.js";
import Match from "../src/models/match.model.js";
import { getTitlesByPlayer } from "../src/services/titles.service.js";
import recordsRouter from "../src/routes/records.route.js";

test("upcoming years become available in December while the default changes at midnight in Buenos Aires", () => {
  assert.deepEqual(getSeasonYears(new Date("2026-12-01T02:59:59Z")), [2026, 2025, 2024, 2021]);
  assert.deepEqual(getSeasonYears(new Date("2026-12-01T03:00:00Z")), [2027, 2026, 2025, 2024, 2021]);
  assert.equal(getCurrentSeason(new Date("2027-01-01T02:59:59Z")), "2026");
  assert.equal(getCurrentSeason(new Date("2027-01-01T03:00:00Z")), "2027");
  assert.deepEqual(getSeasonYears(new Date("2027-01-01T03:00:00Z")), [2027, 2026, 2025, 2024, 2021]);
  assert.deepEqual(getSeasonYears(new Date("2027-12-01T03:00:00Z"), { professionalOnly: true }), [2028, 2027, 2026, 2025, 2024]);
});

test("professional and amateur all-season filters retain their separate starting years and have no fixed upper bound", () => {
  assert.deepEqual(getSeasonDateFilter("all"), { $gte: new Date("2024-01-01") });
  assert.deepEqual(getSeasonDateFilter("all_time"), { $gte: new Date("2021-01-01") });
  for (const year of [2027, 2028, 2030]) {
    assert.deepEqual(getSeasonDateFilter(String(year)), { $gte: new Date(`${year}-01-01`), $lt: new Date(`${year + 1}-01-01`) });
  }
});

test("completed titles roll over in Buenos Aires and continue beyond 2027", async () => {
  assert.deepEqual(getCompletedSeasons(new Date("2027-01-01T02:59:59Z")), [2024, 2025]);
  assert.deepEqual(getCompletedSeasons(new Date("2027-01-01T03:00:00Z")), [2024, 2025, 2026]);
  mock.timers.enable({ apis: ["Date"], now: new Date("2028-01-01T03:00:00Z") });
  const years = [];
  mock.method(Match, "aggregate", async (pipeline) => {
    years.push(pipeline[0].$match.date.$gte.getUTCFullYear());
    return [{ scorers: [], assists: [], matchesPlayed: [], wins: [] }];
  });
  try {
    await getTitlesByPlayer("all");
    assert.deepEqual(years, [2024, 2025, 2026, 2027]);
    await getTitlesByPlayer("2028");
    assert.equal(years.length, 4, "The live season must not award completed titles");
  } finally { mock.restoreAll(); mock.timers.reset(); }
});

test("record defaults change in a running process and all-season streaks accept new years", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-31T23:00:00-03:00") });
  const handler = recordsRouter.stack[0].route.stack[0].handle;
  const filters = [];
  mock.method(Match, "aggregate", async (pipeline) => [{ ...Object.fromEntries(Object.keys(pipeline.at(-1).$facet).map((key) => [key, []])) }]);
  mock.method(Match, "find", (filter) => {
    filters.push(filter);
    return { select() { return this; }, lean: async () => [] };
  });
  try {
    let rendered;
    const res = { render(_view, data) { rendered = data; } };
    await handler({ query: {} }, res);
    assert.equal(rendered.selectedSeason, "2026");
    mock.timers.setTime(new Date("2027-01-01T03:00:00Z").getTime());
    await handler({ query: {} }, res);
    assert.equal(rendered.selectedSeason, "2027");
    for (const season of ["all", "all_time"]) {
      await handler({ query: { season } }, res);
      assert.equal(filters.at(-1).date.$lt, undefined);
      assert.equal(filters.at(-1).date.$gte.getUTCFullYear(), season === "all" ? 2024 : 2021);
      assert.equal(rendered.currentAttendanceStreakTitle, "Partidos jugados en curso");
    }
  } finally { mock.restoreAll(); mock.timers.reset(); }
});
