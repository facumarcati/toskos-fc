export function getRecordStreaks(matches, players, { showOngoing = true } = {}) {
  const eligible = new Map(players.filter((p) => !p.guest && p.name !== "E/C")
    .map((p) => [String(p._id), p]));
  const states = new Map();
  const ordered = matches.filter((m) => m.matchType !== "friendly" && m.date)
    .slice().sort((a, b) => new Date(a.date) - new Date(b.date) || String(a._id).localeCompare(String(b._id)));
  const streakMinimums = {
    results: Math.max(1, Math.min(2, ordered.length)),
    attendance: Math.max(1, Math.min(3, ordered.length)),
  };

  ordered.forEach((match, index) => {
    const seen = new Set();
    for (const entry of match.players || []) {
      const id = String(entry.player?._id ?? entry.player);
      if (!eligible.has(id) || entry.ownGoalScorer || !["A", "B"].includes(entry.team) || seen.has(id)) continue;
      seen.add(id);
      const state = states.get(id) || { name: eligible.get(id).name, playerId: id, current: null, wins: null, losses: null, attendance: null, bestAttendance: null };
      states.set(id, state);
      const previousAttendance = state.attendance;
      const consecutive = previousAttendance?.lastIndex === index - 1;
      state.attendance = {
        count: consecutive ? previousAttendance.count + 1 : 1,
        startDate: consecutive ? previousAttendance.startDate : match.date,
        endDate: match.date, lastIndex: index,
      };
      if (!state.bestAttendance || state.attendance.count >= state.bestAttendance.count) {
        state.bestAttendance = { ...state.attendance };
      }
      if (!Number.isFinite(match.teamA) || !Number.isFinite(match.teamB)) continue;
      const outcome = Math.sign(entry.team === "A" ? match.teamA - match.teamB : match.teamB - match.teamA);
      if (!outcome) {
        state.current = null;
        continue;
      }
      const kind = outcome > 0 ? "wins" : "losses";
      const previous = state.current;
      state.current = {
        kind, count: previous?.kind === kind ? previous.count + 1 : 1,
        startDate: previous?.kind === kind ? previous.startDate : match.date,
        endDate: match.date, lastIndex: index,
      };
      // Prefer the most recent range when a player repeats their personal best.
      if (!state[kind] || state.current.count >= state[kind].count) state[kind] = { ...state.current };
    }
  });

  const rank = (a, b) => b.count - a.count || new Date(b.endDate) - new Date(a.endDate) || a.name.localeCompare(b.name, "es");
  function top(kind) {
    return [...states.values()].filter((s) => s[kind]).map((s) => ({
      playerId: s.playerId, name: s.name, count: s[kind].count,
      startDate: s[kind].startDate, endDate: s[kind].endDate,
      ongoing: showOngoing && s.current?.kind === kind && s.current.lastIndex === s[kind].lastIndex,
    })).sort(rank)
      .slice(0, 3);
  }
  function current(kind) {
    return [...states.values()].filter((s) => s.current?.kind === kind && s.current.count >= streakMinimums.results)
      .map((s) => ({ playerId: s.playerId, name: s.name, count: s.current.count,
        startDate: s.current.startDate, endDate: s.current.endDate, ongoing: showOngoing }))
      .sort(rank);
  }
  function attendanceRows(currentOnly) {
    return [...states.values()].filter((s) => !currentOnly
      || (s.attendance.lastIndex === ordered.length - 1 && s.attendance.count >= streakMinimums.attendance))
      .map((s) => {
        const streak = currentOnly ? s.attendance : s.bestAttendance;
        return { playerId: s.playerId, name: s.name, count: streak.count,
          startDate: streak.startDate, endDate: streak.endDate,
          ongoing: showOngoing && streak.lastIndex === ordered.length - 1 };
      }).sort(rank);
  }
  return {
    streakMinimums,
    topWinningStreaks: top("wins"), topLosingStreaks: top("losses"),
    currentWinningStreaks: current("wins"), currentLosingStreaks: current("losses"),
    topAttendanceStreaks: attendanceRows(false).slice(0, 3), currentAttendanceStreaks: attendanceRows(true),
  };
}
