const normalize = (name) => String(name || "").normalize("NFKC").trim().toLocaleLowerCase("es");
const count = (value) => Math.max(0, Number(value) || 0);
const percentage = (value, total) => total > 0 ? (100 * value / total).toFixed(1) : "0.0";

// Totals cover the whole selected season, including matches without a goal timeline.
export function summarizeAssistConnections(matches, selectedId, direction = "given", partnerId = "") {
  const totals = new Map();
  const links = new Map();
  for (const match of matches) {
    if (match.matchType === "friendly") continue;
    const roster = new Map();
    const names = new Map();
    for (const entry of match.players || []) {
      const player = entry.player;
      if (!player?._id || player.name === "E/C" || entry.ownGoalScorer || !["A", "B"].includes(entry.team)) continue;
      const id = String(player._id);
      if (roster.has(id)) continue;
      roster.set(id, { ...entry, id });
      const name = normalize(player.name);
      names.set(name, names.has(name) ? null : id);
      const total = totals.get(id) || { name: player.name, goals: 0, assists: 0 };
      total.goals += count(entry.goals);
      total.assists += count(entry.assists);
      totals.set(id, total);
    }
    const usedGoals = new Map();
    const usedAssists = new Map();
    for (const goal of match.goalTimeline || []) {
      if (goal.ownGoal) continue;
      const scorer = roster.get(names.get(normalize(goal.scorer)));
      const assister = roster.get(names.get(normalize(goal.assist)));
      if (!scorer || !assister || scorer.id === assister.id || scorer.team !== assister.team) continue;
      const g = usedGoals.get(scorer.id) || 0;
      const a = usedAssists.get(assister.id) || 0;
      if (g >= count(scorer.goals) || a >= count(assister.assists)) continue;
      usedGoals.set(scorer.id, g + 1);
      usedAssists.set(assister.id, a + 1);
      const from = links.get(assister.id) || new Map();
      from.set(scorer.id, (from.get(scorer.id) || 0) + 1);
      links.set(assister.id, from);
    }
  }
  const target = totals.get(String(selectedId)) || { goals: 0, assists: 0 };
  const received = direction === "received";
  const connections = received
    ? [...links].flatMap(([id, to]) => to.has(String(selectedId)) ? [[id, to.get(String(selectedId))]] : [])
    : [...(links.get(String(selectedId)) || [])];
  const detailed = connections.reduce((sum, [, value]) => sum + value, 0);
  const denominator = received ? detailed : target.assists;
  const rows = connections.map(([id, assists]) => ({
    id, name: totals.get(id).name, assists,
    assistShare: percentage(assists, denominator),
    goalShare: percentage(assists, received ? target.goals : totals.get(id).goals),
  })).sort((a, b) => b.assists - a.assists || a.name.localeCompare(b.name, "es"));
  const visibleRows = partnerId ? rows.filter((row) => row.id === String(partnerId)) : rows;
  const missing = received || partnerId ? 0 : Math.max(0, target.assists - detailed);
  return {
    received, rows: visibleRows, detailed, total: denominator, goals: target.goals,
    displayTotal: partnerId ? visibleRows.reduce((sum, row) => sum + row.assists, 0) : denominator,
    missing, missingShare: percentage(missing, denominator),
  };
}
