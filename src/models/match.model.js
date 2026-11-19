import mongoose from "mongoose";

const playerStatsSchema = new mongoose.Schema({
  player: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Player",
  },
  team: String,
  goals: {
    type: Number,
    default: 0,
  },
  assists: {
    type: Number,
    default: 0,
  },
  ownGoalScorer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Player",
    default: null,
  },
});

const matchSchema = new mongoose.Schema({
  submissionId: String,
  submissionHash: String,
  date: {
    type: Date,
    required: true,
    default: Date.now,
  },
  venue: { type: String, default: "" },
  youtubeUrl: { type: String, default: "" },
  youtubeHlUrl: { type: String, default: "" },
  teamA: Number,
  teamB: Number,
  matchType: {
    type: String,
    enum: ["official", "friendly"],
    default: "official",
  },
  players: [playerStatsSchema],
  mvpVotes: [
    {
      voter: String,
      voted: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Player",
      },
    },
  ],
  goalTimeline: [
    {
      scorer: { type: String, default: "" },
      assist: { type: String, default: "" },
      ownGoal: { type: Boolean, default: false },
    },
  ],
});

matchSchema.index({ date: -1, _id: -1 });
matchSchema.index({ submissionId: 1 }, {
  unique: true,
  partialFilterExpression: { submissionId: { $type: "string" } },
});

const Match = mongoose.model("Match", matchSchema);

export default Match;
