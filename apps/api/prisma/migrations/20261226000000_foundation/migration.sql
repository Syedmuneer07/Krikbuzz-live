-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MatchCycleStatus" AS ENUM ('LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('PENDING', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "OverStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "ExtraType" AS ENUM ('NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE');

-- CreateEnum
CREATE TYPE "WicketType" AS ENUM ('BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('ZERO_TO_FIVE', 'SIX_TO_TEN', 'ELEVEN_PLUS');

-- CreateEnum
CREATE TYPE "AiJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiJobType" AS ENUM ('BALL_COMMENTARY', 'INNINGS_SUMMARY');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'FAN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "countryCode" CHAR(2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "battingOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "teamId" UUID NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "currentSeq" INTEGER NOT NULL DEFAULT 0,
    "oversLimit" INTEGER NOT NULL DEFAULT 20,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "teamAId" UUID NOT NULL,
    "teamBId" UUID NOT NULL,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchCycle" (
    "id" UUID NOT NULL,
    "cycleNumber" INTEGER NOT NULL,
    "status" "MatchCycleStatus" NOT NULL DEFAULT 'LIVE',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "matchId" TEXT NOT NULL,
    "winnerTeamId" UUID,

    CONSTRAINT "MatchCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" SERIAL NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "status" "InningsStatus" NOT NULL DEFAULT 'PENDING',
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER,
    "extras" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startedAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "matchCycleId" UUID NOT NULL,
    "battingTeamId" UUID NOT NULL,
    "bowlingTeamId" UUID NOT NULL,
    "strikerId" UUID,
    "nonStrikerId" UUID,
    "currentBowlerId" UUID,

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketOver" (
    "id" UUID NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "status" "OverStatus" NOT NULL DEFAULT 'OPEN',
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "settledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "inningsId" INTEGER NOT NULL,
    "bowlerId" UUID,

    CONSTRAINT "CricketOver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ball" (
    "id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "deliveryIndex" INTEGER NOT NULL,
    "batterRuns" INTEGER NOT NULL,
    "extraRuns" INTEGER NOT NULL,
    "totalRuns" INTEGER NOT NULL,
    "extraType" "ExtraType" NOT NULL DEFAULT 'NONE',
    "isLegal" BOOLEAN NOT NULL,
    "isWicket" BOOLEAN NOT NULL DEFAULT false,
    "wicketType" "WicketType",
    "scoreAfter" INTEGER NOT NULL,
    "wicketsAfter" INTEGER NOT NULL,
    "legalBallsAfter" INTEGER NOT NULL,
    "commentary" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matchId" TEXT NOT NULL,
    "cricketOverId" UUID NOT NULL,
    "strikerId" UUID NOT NULL,
    "nonStrikerId" UUID NOT NULL,
    "bowlerId" UUID NOT NULL,
    "dismissedPlayerId" UUID,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" UUID NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "points" INTEGER,
    "scoredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID NOT NULL,
    "cricketOverId" UUID NOT NULL,

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matchId" TEXT NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiJob" (
    "id" UUID NOT NULL,
    "type" "AiJobType" NOT NULL,
    "status" "AiJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(3),
    "lastError" VARCHAR(500),
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "ballId" UUID,
    "inningsId" INTEGER,

    CONSTRAINT "AiJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Team_shortName_key" ON "Team"("shortName");

-- CreateIndex
CREATE UNIQUE INDEX "Player_teamId_battingOrder_key" ON "Player"("teamId", "battingOrder");

-- CreateIndex
CREATE UNIQUE INDEX "MatchCycle_matchId_cycleNumber_key" ON "MatchCycle"("matchId", "cycleNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_matchCycleId_inningsNumber_key" ON "Innings"("matchCycleId", "inningsNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CricketOver_inningsId_overNumber_key" ON "CricketOver"("inningsId", "overNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_matchId_seq_key" ON "Ball"("matchId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_cricketOverId_deliveryIndex_key" ON "Ball"("cricketOverId", "deliveryIndex");

-- CreateIndex
CREATE INDEX "Prediction_cricketOverId_userId_points_idx" ON "Prediction"("cricketOverId", "userId", "points");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_userId_cricketOverId_key" ON "Prediction"("userId", "cricketOverId");

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiJob_ballId_key" ON "AiJob"("ballId");

-- CreateIndex
CREATE UNIQUE INDEX "AiJob_inningsId_key" ON "AiJob"("inningsId");

-- CreateIndex
CREATE INDEX "AiJob_status_availableAt_idx" ON "AiJob"("status", "availableAt");

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_teamAId_fkey" FOREIGN KEY ("teamAId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_teamBId_fkey" FOREIGN KEY ("teamBId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_winnerTeamId_fkey" FOREIGN KEY ("winnerTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchCycleId_fkey" FOREIGN KEY ("matchCycleId") REFERENCES "MatchCycle"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_battingTeamId_fkey" FOREIGN KEY ("battingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_bowlingTeamId_fkey" FOREIGN KEY ("bowlingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_strikerId_fkey" FOREIGN KEY ("strikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_nonStrikerId_fkey" FOREIGN KEY ("nonStrikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_currentBowlerId_fkey" FOREIGN KEY ("currentBowlerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CricketOver" ADD CONSTRAINT "CricketOver_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CricketOver" ADD CONSTRAINT "CricketOver_bowlerId_fkey" FOREIGN KEY ("bowlerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_cricketOverId_fkey" FOREIGN KEY ("cricketOverId") REFERENCES "CricketOver"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_strikerId_fkey" FOREIGN KEY ("strikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_nonStrikerId_fkey" FOREIGN KEY ("nonStrikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_bowlerId_fkey" FOREIGN KEY ("bowlerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_dismissedPlayerId_fkey" FOREIGN KEY ("dismissedPlayerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_cricketOverId_fkey" FOREIGN KEY ("cricketOverId") REFERENCES "CricketOver"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiJob" ADD CONSTRAINT "AiJob_ballId_fkey" FOREIGN KEY ("ballId") REFERENCES "Ball"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiJob" ADD CONSTRAINT "AiJob_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Additional PostgreSQL invariants beyond Prisma's schema language.
ALTER TABLE "User" ADD CONSTRAINT normalized_email CHECK (
  email = lower(btrim(email)) AND email !~ '[[:space:]]' AND email <> ''
);
ALTER TABLE "Player" ADD CHECK ("battingOrder" > 0);
ALTER TABLE "Match" ADD CHECK ("teamAId" <> "teamBId" AND "currentSeq" >= 0 AND "oversLimit" > 0);
ALTER TABLE "MatchCycle" ADD CHECK ("cycleNumber" > 0);
CREATE UNIQUE INDEX one_live_cycle ON "MatchCycle" ("matchId") WHERE status = 'LIVE';
CREATE UNIQUE INDEX one_live_innings ON "Innings" ("matchCycleId") WHERE status = 'LIVE';

ALTER TABLE "Innings" ADD CONSTRAINT innings_bounds CHECK (
  "inningsNumber" IN (1,2) AND "battingTeamId" <> "bowlingTeamId"
  AND "totalRuns" >= 0 AND wickets BETWEEN 0 AND 10 AND "legalBalls" >= 0
  AND extras BETWEEN 0 AND "totalRuns" AND (target IS NULL OR target > 0)
  AND highlights IS NOT NULL AND cardinality(highlights) IN (0,3)
);
ALTER TABLE "CricketOver" ADD CONSTRAINT over_bounds CHECK (
  "overNumber" > 0 AND "totalRuns" >= 0 AND "legalBalls" BETWEEN 0 AND 6
  AND wickets BETWEEN 0 AND 10
);
ALTER TABLE "Ball" ADD CONSTRAINT ball_bounds CHECK (
  seq > 0 AND "deliveryIndex" > 0 AND "batterRuns" >= 0 AND "extraRuns" >= 0
  AND "totalRuns" = "batterRuns" + "extraRuns"
  AND "scoreAfter" >= "totalRuns" AND "wicketsAfter" BETWEEN 0 AND 10
  AND "legalBallsAfter" >= 0 AND "strikerId" <> "nonStrikerId"
  AND "isLegal" = ("extraType" NOT IN ('WIDE','NO_BALL'))
  AND "isWicket" = ("wicketType" IS NOT NULL)
  AND "isWicket" = ("dismissedPlayerId" IS NOT NULL)
);
ALTER TABLE "Prediction" ADD CHECK (
  (points IS NULL) = ("scoredAt" IS NULL) AND points IN (0,3,10)
);
ALTER TABLE "AiJob" ADD CHECK (attempts >= 0 AND (
  (type = 'BALL_COMMENTARY' AND "ballId" IS NOT NULL AND "inningsId" IS NULL)
  OR (type = 'INNINGS_SUMMARY' AND "ballId" IS NULL AND "inningsId" IS NOT NULL)
));

-- Freeze ownership at every hop, so later changes cannot invalidate a ball.
CREATE FUNCTION protect_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Historical identity is immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER fixed_cycle BEFORE UPDATE OF "matchId" ON "MatchCycle"
  FOR EACH ROW WHEN (OLD."matchId" <> NEW."matchId") EXECUTE FUNCTION protect_history();
CREATE TRIGGER fixed_innings BEFORE UPDATE OF "matchCycleId" ON "Innings"
  FOR EACH ROW WHEN (OLD."matchCycleId" <> NEW."matchCycleId") EXECUTE FUNCTION protect_history();
CREATE TRIGGER fixed_over BEFORE UPDATE OF "inningsId" ON "CricketOver"
  FOR EACH ROW WHEN (OLD."inningsId" <> NEW."inningsId") EXECUTE FUNCTION protect_history();
CREATE TRIGGER monotone_seq BEFORE UPDATE ON "Match"
  FOR EACH ROW WHEN (NEW."currentSeq" < OLD."currentSeq") EXECUTE FUNCTION protect_history();
CREATE TRIGGER immutable_snapshot BEFORE UPDATE ON "Ball"
  FOR EACH ROW WHEN ((to_jsonb(OLD) - 'commentary') <> (to_jsonb(NEW) - 'commentary'))
  EXECUTE FUNCTION protect_history();
CREATE TRIGGER keep_balls BEFORE DELETE ON "Ball" FOR EACH ROW EXECUTE FUNCTION protect_history();

CREATE FUNCTION verify_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "Match" WHERE id = NEW."matchId" AND "currentSeq" = NEW.seq FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sequence not allocated' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM "CricketOver" o JOIN "Innings" i ON i.id = o."inningsId"
    JOIN "MatchCycle" c ON c.id = i."matchCycleId"
    WHERE o.id = NEW."cricketOverId" AND c."matchId" = NEW."matchId" FOR UPDATE OF o;
  IF NOT FOUND OR NEW."deliveryIndex" <> (
    SELECT COALESCE(MAX("deliveryIndex"), 0) + 1 FROM "Ball" WHERE "cricketOverId" = NEW."cricketOverId"
  ) THEN
    RAISE EXCEPTION 'Invalid over or delivery order' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER valid_delivery BEFORE INSERT ON "Ball" FOR EACH ROW EXECUTE FUNCTION verify_delivery();
