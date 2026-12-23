/**
 * Candidate closure pins from the isolated npm lock and official Node 24.24.0.
 * The non-Node graph is identical across targets, including platform resources.
 * Pi 1.0.0 was installed separately on macOS arm64 and on emulated x64 targets.
 * Native platform execution and paid qualification remain separately required.
 * Changing any package, helper, extension or bootstrap requires regenerating all
 * three pins. Never accept a digest supplied only by an installed manifest.
 */
export const PI_DISTRIBUTION_CLOSURE_SHA256 = Object.freeze({
  "darwin-arm64": "786bec48a1e1f37e7d1e3c3a0c01a6504f4f51000407605dc16f64d8cb4d1819",
  "darwin-x64": "41ee87b0c828eff0d92bb65661f845561b6d97977d0880857761a8003bc5499d",
  "linux-x64": "e0c6f67660f9ae4b8d27f94faea8ba2c829057b6e3e757b9ad50949e026dbc6a",
});
