# Live leaderboard

GET /api/matches/:id/leaderboard returns a public leaderboard array. Entries include rank, userId, name, points, totalPredictions, correctPredictions and accuracy as a percentage. An empty match returns an empty array.

The available contract leaves ranking policy open. Aggregate settled entries across all cycles of the requested match. Sort by points descending, exact hits descending, then UUID ascending for stable ordinal ranks. Accuracy divides exact hits by settled entries. The database groups predictions before joining display names. The existing over, user and points index supports the aggregation.

The dashboard highlights the first three places and the signed-in fan. It refreshes on settlement and reconnect. Only public ranking fields leave the server.
