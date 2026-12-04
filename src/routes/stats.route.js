import { Router } from "express";
import { getTitlesByPlayer } from "../services/titles.service.js";
import Match from "../models/match.model.js";
import { getCurrentSeason, getSeasonDateFilter } from "../services/seasons.js";

const router = Router();

router.get("/", async (req, res) => {
  const {
    season = getCurrentSeason(),
    guests,
    sortBy = "goals",
    orderDir = "desc",
  } = req.query;

  const includeGuests = guests === "1";

  const validSorts = [
    "goals",
    "assists",
    "wins",
    "matches",
    "draws",
    "losses",
    "ga",
    "winrate",
  ];

  const sort = validSorts.includes(sortBy) ? sortBy : "goals";

  const sortDirection = orderDir === "asc" ? 1 : -1;

  let matchFilter = { date: getSeasonDateFilter(season) };

  matchFilter.matchType = { $ne: "friendly" };

  const sortObj = {};

  if (sort !== "goals") {
    sortObj.isEC = 1;
  }

  sortObj[sort] = sortDirection;

  if (sort === "goals") {
    sortObj.assists = -1;
    sortObj.matches = 1;
  } else if (sort === "assists") {
    sortObj.goals = -1;
    sortObj.matches = 1;
  } else if (sort === "ga") {
    sortObj.goals = -1;
    sortObj.matches = 1;
  } else if (sort === "wins") {
    sortObj.matches = 1;
    sortObj.goals = -1;
    sortObj.assists = -1;
  } else if (sort === "matches") {
    sortObj.wins = -1;
    sortObj.goals = -1;
    sortObj.assists = -1;
  } else if (sort === "draws") {
    sortObj.matches = 1;
    sortObj.wins = -1;
    sortObj.goals = -1;
  } else if (sort === "losses") {
    sortObj.matches = 1;
    sortObj.wins = -1;
    sortObj.goals = -1;
  } else if (sort === "winrate") {
    sortObj.matches = -1;
    sortObj.wins = -1;
    sortObj.goals = -1;
  }

  const [stats, titlesMap] = await Promise.all([Match.aggregate([
    { $match: matchFilter },
    { $unwind: "$players" },
    {
      $lookup: {
        from: "players",
        localField: "players.player",
        foreignField: "_id",
        as: "playerInfo",
      },
    },
    { $unwind: "$playerInfo" },
    ...(!includeGuests
      ? [{ $match: { "playerInfo.guest": { $ne: true } } }]
      : []),
    {
      $addFields: {
        win: {
          $cond: [
            {
              $or: [
                {
                  $and: [
                    { $eq: ["$players.team", "A"] },
                    { $gt: ["$teamA", "$teamB"] },
                  ],
                },
                {
                  $and: [
                    { $eq: ["$players.team", "B"] },
                    { $gt: ["$teamB", "$teamA"] },
                  ],
                },
              ],
            },
            1,
            0,
          ],
        },
        draw: {
          $cond: [{ $eq: ["$teamA", "$teamB"] }, 1, 0],
        },
        lose: {
          $cond: [
            {
              $or: [
                {
                  $and: [
                    { $eq: ["$players.team", "A"] },
                    { $lt: ["$teamA", "$teamB"] },
                  ],
                },
                {
                  $and: [
                    { $eq: ["$players.team", "B"] },
                    { $lt: ["$teamB", "$teamA"] },
                  ],
                },
              ],
            },
            1,
            0,
          ],
        },
        isEC: { $eq: ["$playerInfo.name", "E/C"] },
      },
    },
    {
      $addFields: {
        win: { $cond: ["$isEC", 0, "$win"] },
        draw: { $cond: ["$isEC", 0, "$draw"] },
        lose: { $cond: ["$isEC", 0, "$lose"] },
      },
    },
    {
      $group: {
        _id: "$players.player",
        name: { $first: "$playerInfo.name" },
        isGuest: { $first: "$playerInfo.guest" },
        matches: {
          $sum: { $cond: [{ $eq: ["$playerInfo.name", "E/C"] }, 0, 1] },
        },
        wins: {
          $sum: { $cond: [{ $eq: ["$playerInfo.name", "E/C"] }, 0, "$win"] },
        },
        draws: {
          $sum: { $cond: [{ $eq: ["$playerInfo.name", "E/C"] }, 0, "$draw"] },
        },
        losses: {
          $sum: { $cond: [{ $eq: ["$playerInfo.name", "E/C"] }, 0, "$lose"] },
        },
        goals: { $sum: "$players.goals" },
        assists: { $sum: "$players.assists" },
      },
    },
    {
      $addFields: {
        isEC: { $eq: ["$name", "E/C"] },
        ga: { $add: ["$goals", "$assists"] },
        winrate: { $cond: [{ $gt: ["$matches", 0] }, { $round: [{ $multiply: [{ $divide: ["$wins", "$matches"] }, 100] }, 1] }, 0] },
      },
    },
    {
      $sort: sortObj,
    },
  ]), getTitlesByPlayer(season)]);

  stats.forEach((player) => {
    player.titles = titlesMap[player._id?.toString()] || 0;
  });

  res.render("stats", {
    ...(req.xhr ? { layout: false } : {}),
    stats,
    selectedSeason: season,
    includeGuests,
    showWinrate: req.query.wr === "1",
    selectedSort: sort,
    selectedOrderDir: orderDir,
  });
});

export default router;
