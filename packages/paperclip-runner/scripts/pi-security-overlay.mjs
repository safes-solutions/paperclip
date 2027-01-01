import { createHash } from "node:crypto";
import { copyFile, lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PI_DISTRIBUTION_LOCK_SHA256 } from "../src/drivers/acpx/pi-node-pins.ts";

// Pi 1.0.0 ships these dependencies inside its archive. A successful npm ci
// against the outer lock alone leaves those five original payloads in place.
// The extra dependency belongs to minimatch 11. No other changes are allowed.
const corrections = {
  "cross-spawn": { original: "7.0.6", version: "7.1.1" },
  "minimatch": { original: "10.2.6", version: "11.0.33" },
  "semver": { original: "7.8.5", version: "7.8.6" },
  "undici": { original: "8.10.2", version: "8.14.1" },
  "ws": { original: "8.21.0", version: "8.23.4" },
  "@isaacs/nonrecursive-glob-match": { original: null, version: "1.1.15" },
};
const pi = "node_modules/@earendil-works/pi-coding-agent";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const shrinkwrapSha256 = "7e4fee77ddb6a63ef9bfaa090d82dfbd04ed20ea92e8914574c13782471f60bf";
const manifestSha256 = "c14f4050ef27dca91d3650e7446bc9927296a926224dba50a0e02f5d9fd4d95b";

// Check both complete inputs before npm sees any resolved URL or package name.
export function assertPiBuildInputs(manifest, lock) {
  if (sha256(manifest) !== manifestSha256 || sha256(lock) !== PI_DISTRIBUTION_LOCK_SHA256) {
    throw new Error("Pi build inputs differ from their reviewed pins");
  }
}

// Unrelated paths use the ordinary shrinkwrap rules. A known path must
// match its approved change, even if the outer lock also names the old version.
export function matchesPiCorrection(path, original, replacement) {
  const name = path.slice("node_modules/".length);
  if (!path.startsWith("node_modules/") || !Object.hasOwn(corrections, name)) return undefined;
  const change = corrections[name];
  if (change.original === null || change.original !== original?.version || change.version !== replacement?.version) return false;
  // This is a second, field-level check in addition to the complete file
  // digests. Never accept a same-version tarball from another origin.
  const source = `https://registry.npmjs.org/${name}/-/${name}-`;
  return original.resolved === source + change.original + ".tgz" &&
    replacement.resolved === source + change.version + ".tgz" &&
    original.integrity === integrity[name].original && replacement.integrity === integrity[name].replacement;
}

const integrity = {
  "cross-spawn": {
    original: "sha512-uV2QOWP2nWzsy2aMp8aRibhi9dlzF5Hgh5SHaB9OiTGEyDTiJJyx0uy51QXdyWbtAHNua4XJzUKca3OzKUd3vA==",
    replacement: "sha512-5C1f5EJPk6MZcJQRmWrfv8T5Vo+9H/OIZTOJdrTAZlmQDeMdmZxMQD6IHJMkvmF253SajbDvJ8UHJy3xjj9tyA==",
  },
  "minimatch": {
    original: "sha512-vpLQEs+VLCr1nU0BXS07maYoFwlDAH0gngQuuttxIwutDFEMHq2blX+8vpgxDdK3J1PwjCJiep77OitTZ4Ll1A==",
    replacement: "sha512-c3tJtUdqWVMukGJK5Zuw5Ch4dWm3iUYV6+dnHEiAoXedMbXpXBJiP21ZOiUOlYQmsgvORlVZih5gVlDqGQ0ddw==",
  },
  "semver": {
    original: "sha512-Y7/KDsb8LjooZpwaqGyulO6DQlksgCncchHGk+sZIY4SBvUocMBEFH5Ur1fI4dV+Jvl0w6cjvucaIi40puRioA==",
    replacement: "sha512-9lpSSU4Mly3mrtruwLs1eLK6+gzbzqeBFwRNjIjE+9LuDpWdYctrQlQ3ej1Ilgi7gknpsTRnPoLP8DpCHqHIJw==",
  },
  "undici": {
    original: "sha512-/y4/bH9YNU5hi9NIrpOuvGXFcxrj3CMrV+/AYpowAYTpHn8gX/XPFjNy766FPoYY0miQhdW977JFWKGNhBdwyQ==",
    replacement: "sha512-mZ8eZekRw1Cv94xAigmXNwZJqvLz8VSt4w61TYkf61twqjTMog818vNzOIbnnuUeyWE5VrKQHG3607WVwRHEGQ==",
  },
  "ws": {
    original: "sha512-Vsp28b7DRcimFQvrqu2Wek3z1iYxDCWqHYB8Qsnk/S4RfaCQzPGPyBNuVjJV3cd6UiKtUtp6sNM77gWvzcCH+g==",
    replacement: "sha512-fCvBW950sCPQdxt9hnxMvBNfEuoVX+yoX47AfFV1lrNkH2UVa51ek9M44MbNYqJ8yL6akB3JNdzSYGjeDv3DMw==",
  },
};

/** Reinstall only the corrected subgraph from the SRI-pinned outer lock. */
export async function applyPiSecurityOverlay(runtimeRoot, staging, install) {
  const source = join(runtimeRoot, pi);
  const bytes = await readFile(join(runtimeRoot, "package-lock.json"));
  assertPiBuildInputs(await readFile(join(runtimeRoot, "package.json")), bytes);
  const upstream = await readFile(join(source, "npm-shrinkwrap.json"));
  if (sha256(upstream) !== shrinkwrapSha256) throw new Error("Pi upstream shrinkwrap digest changed");
  const lock = JSON.parse(bytes);
  const original = JSON.parse(upstream).packages;
  const overlay = join(staging, "dependency-corrections");
  await mkdir(overlay);
  const dependencies = {};
  const replacements = Object.keys(corrections);
  for (const name of replacements) {
    const path = `node_modules/${name}`;
    const entry = lock.packages[`${pi}/${path}`];
    const change = corrections[name];
    if (entry?.version !== change.version || (change.original === null
      ? Object.hasOwn(original, path)
      : !matchesPiCorrection(path, original[path], entry))) {
      throw new Error(`Pi correction is not approved for ${name}`);
    }
    dependencies[name] = change.version;
  }

  // This reviewed subgraph is flat. Include its complete transitive inputs in
  // the temporary lock so npm cannot resolve new dependencies during setup.
  const pkg = { name: "paperclip-pi-security-overlay", version: "1.0.0", private: true, dependencies };
  const packages = { "": pkg };
  const required = new Set(replacements);
  for (const name of required) {
    const path = `node_modules/${name}`;
    const entry = lock.packages[`${pi}/${path}`];
    if (!entry?.integrity || !entry?.resolved) throw new Error(`Missing Pi overlay dependency: ${name}`);
    packages[path] = entry;
    for (const dependency of Object.keys(entry.dependencies ?? {})) required.add(dependency);
  }
  await writeFile(join(overlay, "package.json"), JSON.stringify(pkg));
  await writeFile(join(overlay, "package-lock.json"), JSON.stringify({
    name: pkg.name, version: pkg.version, lockfileVersion: 3, requires: true, packages,
  }));
  for (const name of [".npmrc", ".npmrc-global"]) await copyFile(join(runtimeRoot, name), join(overlay, name));
  await install(overlay);

  for (const name of replacements) {
    const from = join(overlay, "node_modules", name);
    const to = join(source, "node_modules", name);
    if (await realpath(from) !== from || await realpath(to) !== to ||
        !(await lstat(from)).isDirectory() || !(await lstat(to)).isDirectory()) {
      throw new Error("Pi dependency replacement escaped its private staging directory");
    }
    const before = JSON.parse(await readFile(join(to, "package.json"), "utf8"));
    const after = JSON.parse(await readFile(join(from, "package.json"), "utf8"));
    const { original, version } = corrections[name];
    if (before.name !== name || before.version !== (original ?? version) ||
        after.name !== name || after.version !== version) {
      throw new Error(`Pi dependency replacement failed its identity check: ${name}`);
    }
    await rm(to, { recursive: true });
    await rename(from, to);
  }
}
