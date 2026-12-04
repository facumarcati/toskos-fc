import { getCurrentSeason, getSeasonYears, getSeasonDateFilter } from "./seasons.js";

export const MATCH_PAGE_SIZE = 12;
const timezone = "America/Argentina/Buenos_Aires";
const monthLabel = new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: "UTC" });
const headingLabel = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: timezone });

export async function loadMatchList(model, { season = getCurrentSeason(), month = "", venue = "", order = "desc", page = "1" }) {
  const seasons = getSeasonYears().map(String);
  const filter = {};
  if (seasons.includes(season) || season === "all" || season === "all_time") filter.date = getSeasonDateFilter(season);
  // One season scan supplies both dependent selectors.
  const options = await model.aggregate([
    { $match: filter },
    { $group: { _id: { month: { $month: { date: "$date", timezone } }, venue: "$venue" } } },
  ]);
  const months = [...new Set(options.map((row) => row._id.month))].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b)
    .map((m) => ({ value: String(m), label: monthLabel.format(new Date(Date.UTC(2000, m - 1, 15))) }));
  const selectedMonth = months.some((m) => m.value === month) ? month : "";
  const venues = [...new Set(options.filter((row) => !selectedMonth || String(row._id.month) === selectedMonth)
    .map((row) => row._id.venue).filter(Boolean))].sort();
  const selectedVenue = venues.includes(venue) ? venue : "";
  if (selectedMonth) {
    if (seasons.includes(season)) filter.date = {
      $gte: new Date(Date.UTC(Number(season), Number(selectedMonth) - 1, 1, 3)),
      $lt: new Date(Date.UTC(Number(season), Number(selectedMonth), 1, 3)),
    };
    else filter.$expr = { $eq: [{ $month: { date: "$date", timezone } }, Number(selectedMonth)] };
  }
  if (selectedVenue) filter.venue = selectedVenue;
  const pageNumber = Math.max(1, Math.min(100000, Number.parseInt(page, 10) || 1));
  const direction = order === "asc" ? 1 : -1;
  const [matchesRaw, [overview]] = await Promise.all([
    model.find(filter)
      .select("date venue teamA teamB matchType players mvpVotes youtubeUrl youtubeHlUrl")
      .populate("players.player", "name guest")
      .populate("players.ownGoalScorer", "name")
      .sort({ date: direction, _id: direction })
      .skip((pageNumber - 1) * MATCH_PAGE_SIZE).limit(MATCH_PAGE_SIZE + 1).lean(),
    model.aggregate([
      { $match: filter },
      { $facet: {
        totals: [{ $group: { _id: null, matchCount: { $sum: 1 },
          winsA: { $sum: { $cond: [{ $gt: ["$teamA", "$teamB"] }, 1, 0] } },
          winsB: { $sum: { $cond: [{ $gt: ["$teamB", "$teamA"] }, 1, 0] } },
          draws: { $sum: { $cond: [{ $eq: ["$teamA", "$teamB"] }, 1, 0] } },
          goalsA: { $sum: "$teamA" }, goalsB: { $sum: "$teamB" },
        } }],
        months: [{ $group: { _id: { $dateTrunc: { date: "$date", unit: "month", timezone } }, count: { $sum: 1 } } }],
      } },
    ]),
  ]);
  const hasMore = matchesRaw.length > MATCH_PAGE_SIZE;
  const params = new URLSearchParams({ season: season || "all", order: direction === 1 ? "asc" : "desc", page: String(pageNumber + 1) });
  if (selectedMonth) params.set("month", selectedMonth);
  if (selectedVenue) params.set("venue", selectedVenue);
  return {
    matchesRaw: matchesRaw.slice(0, MATCH_PAGE_SIZE), months, venues, selectedMonth, selectedVenue,
    totals: overview?.totals?.[0] || { matchCount: 0, winsA: 0, winsB: 0, draws: 0, goalsA: 0, goalsB: 0 },
    monthTotals: new Map((overview?.months || []).map((row) => {
      const parts = headingLabel.formatToParts(new Date(row._id));
      return [`${parts.find((part) => part.type === "month").value} ${parts.find((part) => part.type === "year").value}`, row.count];
    })),
    nextPageUrl: hasMore ? `/matches?${params}` : null,
  };
}
