// Count a match only when every selected player has a regular entry on one team.
export function summarizeGroup(matches, players) {
  const ids = players.map((player) => String(player._id));
  const stats = { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, matches: [] };
  const individuals = players.map((player) => ({ name: player.name, goals: 0, assists: 0 }));
  if (ids.length < 2) return null;
  for (const match of matches) {
    if (match.matchType === "friendly") continue;
    const entries = ids.map((id) => match.players.find((entry) =>
      String(entry.player?._id ?? entry.player) === id && !entry.ownGoalScorer && ["A", "B"].includes(entry.team)));
    if (entries.some((entry) => !entry) || entries.some((entry) => entry.team !== entries[0].team)) continue;
    const team = entries[0].team;
    const gf = Number(team === "A" ? match.teamA : match.teamB);
    const ga = Number(team === "A" ? match.teamB : match.teamA);
    stats.played++;
    stats.goalsFor += gf;
    stats.goalsAgainst += ga;
    if (gf > ga) stats.wins++;
    else if (gf < ga) stats.losses++;
    else stats.draws++;
    entries.forEach((entry, index) => {
      individuals[index].goals += Number(entry.goals) || 0;
      individuals[index].assists += Number(entry.assists) || 0;
    });
    stats.matches.push({ _id: match._id, date: match.date, venue: match.venue, teamA: match.teamA, teamB: match.teamB, teamOfA: team });
  }
  stats.matches.sort((a, b) => new Date(b.date) - new Date(a.date));
  stats.winrate = stats.played ? (stats.wins / stats.played * 100).toFixed(1) : "0";
  stats.individuals = individuals.sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.name.localeCompare(b.name, "es"));
  return stats;
}
