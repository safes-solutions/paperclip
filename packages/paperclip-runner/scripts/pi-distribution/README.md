# Pi runtime security updates

The Pi 1.0.0 npm archive includes its own shrinkwrap and bundled dependencies.
An outer lock update can pass `npm ci` while the bundled files still contain the
previous versions. Always use the runner materializer to build this runtime.

By default, profile 29 uses the verified Node 24.24.0 archive, including
its bundled npm 11.21.3 and built-in Undici 7.30.4.
The official [Node release checksums](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt)
cover the archives. The runner also checks each executable's hash and size.

With `--node=/absolute/path/to/node`, the CLI still checks the Node executable
and Undici, but runs `npm` from `PATH` without checking its version. Omit
`--node` for release builds. For a local override, put the matching npm first
on `PATH` and check that `npm --version` prints `11.21.3`. npm 10 can remove
platform-specific files bundled by Pi.

The two installs use `npm ci --ignore-scripts`. The first unpacks Pi. The second
installs the exact replacement graph into a separate private directory. Both use
the reviewed outer lock, the public registry and SHA-512 package integrity. The
materializer checks the build inputs and the original publisher shrinkwrap,
replaces only the named package directories, then verifies installed versions and
the complete file inventory against the target pin. The separate pinned
brace-expansion patch still applies.

| Runtime package | Installed version |
| --- | --- |
| cross-spawn | 7.1.1 |
| minimatch | 11.0.20 |
| @isaacs/nonrecursive-glob-match | 1.1.9 |
| semver | 7.8.6 |
| undici | 8.14.1 |
| ws | 8.23.4 |
| brace-expansion | 5.0.12 |

Publisher metadata and its shrinkwrap retain the upstream version declarations
for verification. Inspect the installed package directories and their bytes when
checking the resulting runtime. A lock scan alone cannot prove this replacement.

## Release checks

1. Review the npm tarball integrity, the original shrinkwrap and the official
   Node archive and executable digests for every supported target. Keep the
   existing profile fixtures immutable.
2. Run `node --test scripts/materialize-pi-distribution.test.mjs scripts/provision-pi-package.test.mjs`
   and the Pi installation, provisioning, runtime and profile compatibility
   tests from the runner package. Run `node scripts/generate-acpx-profiles.mjs --check`
   to verify the TypeScript and Rust declarations.
3. Independently materialize and verify fresh copies on native darwin-arm64,
   darwin-x64 and linux-x64. Compare the full file inventories with the reviewed
   target pins, confirm the platform library checks and exercise the installed
   package layout. Stop on any discrepancy. Never take a replacement pin from an
   existing installation.
4. Before release, complete the native launch, provider and public-install checks
   for the new profile with separate authorization. Offline tests and emulated
   builds do not establish native or live provider qualification.

Old profiles remain decodable for recovery. The runner rejects their launch and
rejects stale installation metadata. After release, stop dependent sessions and
retire the previous target directory under the runner's Pi provider assets.
Run `paperclipai runtime setup pi` from the updated package to verify a new
installation. Setup refuses to overwrite an existing unverified directory.
