// Environment settings. The deploy workflow switches env to "stg" for the /stg/ copy.
window.WHEN_AM_I_CONFIG = {
  env: "prod",
  roundsUrl: "data/rounds.json",
  demoRoundsUrl: "data/rounds.demo.json", // used only outside production when no real rounds exist
  roundsPerGame: 5,
  roundSeconds: 120,
  walkBudgetMeters: 500,
  roamRadiusMeters: 200,
  insideMaxRatio: 0.7,
  minYear: 1900,
  maxYear: 2026
};
