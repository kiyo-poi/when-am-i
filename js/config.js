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
  maxYear: 2026,
  // Mapillary client token: read-only and meant to be public (it ships in the page, like a map key).
  mapillaryToken: "MLY|41353878027543896|a1262c01c587d11e87523b56fc6c498c"
};
