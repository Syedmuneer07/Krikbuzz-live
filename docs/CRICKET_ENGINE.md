# Cricket engine

The pure modules under apps/api/src/engine take an innings state, ordered batting IDs, stored over limit and delivery outcome. They return a new state and a separate immutable delivery snapshot. Generation, persistence and transport have separate owners.

## Rules

- Store legal deliveries as integers. Display floor(balls / 6) followed by a dot and balls modulo six. Thus 94 balls display as 15.4. Divide runs times six by legal balls for current rate and economy. Required rate uses runs still needed and legal balls left. Strike rate is runs times 100 divided by balls faced. Zero denominators return zero.
- An ordinary delivery can score 0, 1, 2, 3, 4 or 6 off the bat. Wides and no-balls add one automatic run without consuming a legal ball. The automatic penalty never changes ends. If that penalty wins the chase, the result is final before further scoring.
- Count a no-ball as faced by the striker under this simulation convention. Exclude wides. Charge the bowler for wides and no-balls including bat runs. Byes and leg byes consume legal deliveries without charging batter or bowler.
- Odd physical runs exchange ends. The sixth legal delivery exchanges ends again. The incoming batter replaces the dismissed striker before the change of ends. Run-outs count only against the team wicket tally. End the innings at ten wickets, the stored legal-ball limit or a successful chase.
- The second team chases first innings runs plus one. Reaching the target wins by remaining wickets. Equal final totals tie. Otherwise the first side wins by the difference in runs. No super over.

## Simplified simulation

Team A bats first. The last five roster slots rotate as bowlers. The generator uses relative weights for dots, singles, doubles, triples, fours, sixes, wickets, wides, no-balls, byes and leg byes of 30, 31, 10, 1, 12, 6, 5, 3, 2, 1 and 1. Pass overrides and a random function to generator for deterministic scenarios. Extras are normally singles. The engine also accepts a batter boundary on a no-ball.

Dismissals are striker-only, scoreless and on ordinary legal balls. Bowled, caught, LBW, run out, stumped and hit wicket are supported. Crossing during dismissals, non-striker run-outs, free hits, weather adjustments, overthrows and unusual combinations are outside this model. Delivery descriptions use recorded facts. No provider generates them.

Player figures are derived from the current cycle's persisted innings. This bounds ordinary T20 reads independently of the number of past cycles. Current batters and bowler come from the post-delivery innings row. Ball participants always describe the delivery just played.
