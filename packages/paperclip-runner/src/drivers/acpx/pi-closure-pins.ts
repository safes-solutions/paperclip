/**
 * Candidate closure pins from the isolated npm lock and official Node 24.24.0.
 * The non-Node graph is identical across targets, including platform resources.
 * Pi 1.0.0 was installed separately on macOS arm64 and on emulated x64 targets.
 * Native platform execution and paid qualification remain separately required.
 * Changing any package, helper, extension or bootstrap requires regenerating all
 * three pins. Never accept a digest supplied only by an installed manifest.
 */
export const PI_DISTRIBUTION_CLOSURE_SHA256 = Object.freeze({
  "darwin-arm64": "bf02bec14cf4e47fa1bc5588d7cbf8df27bd94736d7f20aaf11fa9e9d320b170",
  "darwin-x64": "36c24923bb38cd8aca050d2f948f436c013d338d27ff12d389c0629574a7dd69",
  "linux-x64": "1dce2d47cc0b246120f66dfdd7ce384b7b8aef5f5ca6cf2b317fe62e7a8f431c",
});
