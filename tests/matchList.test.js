import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMatchList, MATCH_PAGE_SIZE } from "../src/services/matchList.js";
import { addMatchMonthHeadings } from "../src/services/matchMonths.js";

function modelFixture() {
  const reads = [];
  const metadata = [{ _id: { month: 10, venue: "Tigre" } }, { _id: { month: 9, venue: "Otra" } }];
  const totals = { matchCount: 28, winsA: 12, winsB: 13, draws: 3, goalsA: 210, goalsB: 200 };
  const query = { select(value) { reads.push(["select", value]); return this; }, populate(...value) { reads.push(["populate", ...value]); return this; },
    sort(value) { reads.push(["sort", value]); return this; }, skip(value) { reads.push(["skip", value]); return this; }, limit(value) { reads.push(["limit", value]); return this; },
    lean: async () => Array.from({ length: MATCH_PAGE_SIZE + 1 }, (_, i) => ({ _id: String(i), date: new Date("2026-10-02T15:00:00Z") })),
  };
  const model = { aggregate: async (pipeline) => {
    reads.push(["aggregate", pipeline]);
    return pipeline.at(-1).$facet ? [{ totals: [totals], months: [{ _id: new Date("2026-10-01T03:00:00Z"), count: 28 }] }] : metadata;
  }, find: (filter) => { reads.push(["find", structuredClone(filter)]); return query; } };
  return { model, reads, totals };
}

test("match pages limit populated cards while retaining totals and month counts for the full filter", async () => {
  const { model, reads, totals } = modelFixture();
  const result = await loadMatchList(model, { season: "2026", month: "10", venue: "Tigre", page: "2", order: "asc" });
  assert.equal(result.matchesRaw.length, 12);
  assert.deepEqual(result.totals, totals);
  assert.equal(result.monthTotals.get("octubre 2026"), 28);
  assert.equal(addMatchMonthHeadings(result.matchesRaw, result.monthTotals)[0].monthHeading.count, 28);
  assert.deepEqual(reads.find(([type]) => type === "sort")[1], { date: 1, _id: 1 });
  assert.equal(reads.find(([type]) => type === "skip")[1], 12);
  assert.equal(reads.find(([type]) => type === "limit")[1], 13);
  assert.deepEqual(result.venues, ["Tigre"]);
  const filter = reads.find(([type]) => type === "find")[1];
  assert.equal(filter.date.$gte.toISOString(), "2026-10-01T03:00:00.000Z");
  assert.equal(filter.venue, "Tigre");
  const next = new URL(result.nextPageUrl, "https://example.test");
  assert.equal(next.searchParams.get("page"), "3");
  assert.equal(next.searchParams.get("venue"), "Tigre");
  assert.equal(reads.filter(([type]) => type === "aggregate").length, 2);
  assert.ok(!reads.find(([type]) => type === "select")[1].includes("goalTimeline"));
});

test("unavailable filters reset; the last page has no continuation; empty lists keep zero totals", async () => {
  const { model } = modelFixture();
  const originalFind = model.find;
  model.find = (filter) => { const query = originalFind(filter); query.lean = async () => []; return query; };
  const originalAggregate = model.aggregate;
  model.aggregate = (pipeline) => pipeline.at(-1).$facet ? Promise.resolve([{ totals: [], months: [] }]) : originalAggregate(pipeline);
  const result = await loadMatchList(model, { season: "all", month: "2", venue: "Inexistente", page: "invalid" });
  assert.equal(result.selectedMonth, "");
  assert.equal(result.selectedVenue, "");
  assert.equal(result.nextPageUrl, null);
  assert.equal(result.totals.matchCount, 0);
  assert.deepEqual(result.matchesRaw, []);
});
