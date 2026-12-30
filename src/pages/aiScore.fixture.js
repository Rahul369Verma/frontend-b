// Made from the real backend: logic/analytics/aiScore.js scoreVerdicts over 33 closed trades and 5 AI logs.
export const SCORE = {
 "days": 180,
 "since": "2026-07-03T00:00:00.000Z",
 "filters": {},
 "window": {
  "trades": 33,
  "logs": 5
 },
 "confirms": {
  "label": "AI CONFIRM",
  "n": 24,
  "total": -1200,
  "expectancy": -50,
  "winRate": 50,
  "best": 410,
  "worst": -510,
  "joinedToAnAiLog": 0,
  "note": "Realised net P&L of trades the AI confirmed. This is the only AI-gated population with observable outcomes."
 },
 "confirmedVsNoAi": {
  "confirmed": {
   "label": "AI confirmed",
   "n": 24,
   "total": -1200,
   "expectancy": -50,
   "winRate": 50,
   "best": 410,
   "worst": -510
  },
  "noAi": {
   "label": "no AI verdict (gate off)",
   "n": 9,
   "total": 180,
   "expectancy": 20,
   "winRate": 55.6,
   "best": 100,
   "worst": -60
  },
  "test": {
   "t": -0.81,
   "df": 25,
   "significantAt5pct": false,
   "note": "Welch t on per-trade net P&L. Trades are not independent (same days, same regimes), so treat this as a smell test, not a proof."
  },
  "confounded": true,
  "note": "Observational, not randomised: AI-on and AI-off populations differ in strategy, symbol and period. Treat a gap as evidence to investigate, not as a measured treatment effect. Narrow with ?strategy= or ?deploymentId= to compare like with like."
 },
 "calibration": {
  "buckets": [
   {
    "range": "50-59",
    "lo": 50,
    "hi": 60,
    "label": "50-59",
    "n": 12,
    "total": 4260,
    "expectancy": 355,
    "winRate": 100,
    "best": 410,
    "worst": 300
   },
   {
    "range": "90-100",
    "lo": 90,
    "hi": 101,
    "label": "90-100",
    "n": 12,
    "total": -5460,
    "expectancy": -455,
    "winRate": 0,
    "best": -400,
    "worst": -510
   }
  ],
  "correlation": -0.996,
  "highVsLow": {
   "high": {
    "label": "confidence ≥80",
    "n": 12,
    "total": -5460,
    "expectancy": -455,
    "winRate": 0,
    "best": -400,
    "worst": -510
   },
   "low": {
    "label": "confidence <80",
    "n": 12,
    "total": 4260,
    "expectancy": 355,
    "winRate": 100,
    "best": 410,
    "worst": 300
   },
   "test": {
    "t": -55.03,
    "df": 22,
    "significantAt5pct": true,
    "note": "Welch t on per-trade net P&L. Trades are not independent (same days, same regimes), so treat this as a smell test, not a proof."
   }
  },
  "withConfidence": 24,
  "withoutConfidence": 0,
  "verdict": "confidence is INVERTED — higher confidence has been worse. Do not gate on it."
 },
 "byModel": [
  {
   "label": "model-a",
   "n": 12,
   "total": -5460,
   "expectancy": -455,
   "winRate": 0,
   "best": -400,
   "worst": -510
  },
  {
   "label": "model-b",
   "n": 12,
   "total": 4260,
   "expectancy": 355,
   "winRate": 100,
   "best": 410,
   "worst": 300
  }
 ],
 "reviews": {
  "applied": {
   "label": "a review was applied",
   "n": 0,
   "total": 0,
   "expectancy": null,
   "winRate": null,
   "best": null,
   "worst": null
  },
  "refused": {
   "label": "reviews ran but the engine refused them",
   "n": 2,
   "total": -810,
   "expectancy": -405,
   "winRate": 0,
   "best": -400,
   "worst": -410
  },
  "none": {
   "label": "no review ran",
   "n": 31,
   "total": -210,
   "expectancy": -7,
   "winRate": 54.8,
   "best": 410,
   "worst": -510
  },
  "test": null,
  "note": "The one genuine A/B here: both groups traded, so both have outcomes. A review the engine REFUSED (stop through the market, TP not beyond price, cap exhausted) is the natural control for one it applied."
 },
 "rejects": {
  "n": 1,
  "skipped": 1,
  "errors": 1,
  "expectancy": null,
  "counterfactual": "UNOBSERVABLE",
  "why": "A REJECT means no order was placed, so there is no fill, no exit and no P&L to score. trade_history.ai_decision is CONFIRM on every doc that has one — rejected signals never become trades. Any \"REJECTs beat CONFIRMs\" claim must come from a reconstruction (replay the rejected signal against the option-chain archive under the same SL/TP), NOT from realised data, and must be labelled as such.",
  "howToGetIt": "Run the archive-replay counterfactual: for each REJECT, price the option it would have bought and apply the strategy exits over the archived chain. Only valid where the archive covers that session."
 },
 "coverage": {
  "closedTrades": 33,
  "withAVerdict": 24,
  "withoutAVerdict": 9,
  "withoutAVerdictWhy": "AI confirmation was off for this deployment, or the signal predates it — these are NOT rejects and must not be counted as such",
  "logsUnjoinable": 1,
  "logsUnjoinableWhy": "no job_id and no trade_id — cannot be tied to an outcome at all"
 }
};
