export const PROFESSIONAL_START_YEAR = 2024;
export const AMATEUR_SEASONS = [2021];
const calendar = new Intl.DateTimeFormat("en", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "numeric" });

export function getCurrentSeason(now = new Date()) {
  return calendar.formatToParts(now).find((part) => part.type === "year").value;
}

export function getSeasonYears(now = new Date(), { professionalOnly = false, includeUpcoming = true } = {}) {
  const parts = calendar.formatToParts(now);
  const current = Number(parts.find((part) => part.type === "year").value);
  const december = Number(parts.find((part) => part.type === "month").value) === 12;
  const latest = current + (includeUpcoming && december ? 1 : 0);
  const professional = Array.from({ length: Math.max(0, latest - PROFESSIONAL_START_YEAR + 1) }, (_, i) => latest - i);
  return professionalOnly ? professional : [...professional, ...AMATEUR_SEASONS];
}

export function getCompletedSeasons(now = new Date()) {
  const current = Number(getCurrentSeason(now));
  return Array.from({ length: Math.max(0, current - PROFESSIONAL_START_YEAR) }, (_, i) => PROFESSIONAL_START_YEAR + i);
}

export function getSeasonDateFilter(season, now = new Date()) {
  if (season === "all" || season === "all_time") {
    const first = season === "all_time" ? Math.min(...AMATEUR_SEASONS) : PROFESSIONAL_START_YEAR;
    return { $gte: new Date(`${first}-01-01`) };
  }
  const year = /^\d{4}$/.test(String(season)) ? Number(season) : Number(getCurrentSeason(now));
  return { $gte: new Date(`${year}-01-01`), $lt: new Date(`${year + 1}-01-01`) };
}
