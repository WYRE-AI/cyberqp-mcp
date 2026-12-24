# Changelog

All notable changes to this project will be documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

Per-version release notes for tagged releases are published on the [GitHub Releases page](https://github.com/WYRE-AI/cyberqp-mcp/releases) - `semantic-release` generates them from commit history at release time.

## [Unreleased]

### Changed

- Updated the tool-input limit error message to "Tool input has more than 10000 values. Send fewer values."; the limit and error behavior remain unchanged.

### Added

- **US/EU region support (WYREAI-2375).** The upstream CyberQP host is now chosen from a fixed allowlist: `us` -> `https://us.getquickpass.com` (default) and `eu` -> `https://eu.getquickpass.com`. In gateway mode the region comes from the per-request `X-CyberQP-Region` header (trimmed, case-insensitive; absent means `us`; `CYBERQP_REGION` is ignored) and is carried in request-scoped storage, so concurrent tenants stay isolated. stdio and single-tenant HTTP read `CYBERQP_REGION`. Any other value is rejected: HTTP answers `400`, and an unsupported `CYBERQP_REGION` stops the server at startup. URLs or hostnames are never accepted, so region selection cannot be used for SSRF.

### Security

- Bump vite to 7.3.8 (via vitest ^3.2.4) to fix CVE-2026-140097 / GHSA-p4f5-76q4-ffq7 in the dev server (WYREAI-2194).

### Changed

- **Node.js 22 is now the minimum supported version, and the Docker image runs on Node.js 26.** `engines.node` moves from `>=20.0.0` to `>=22.0.0`, both Dockerfile stages move from `node:20-alpine` to `node:26-alpine`, and CI now tests on Node 22.x and 26.x instead of 20.x and 22.x. Node 20 is no longer supported.
- Release images are now signed with cosign keyless signing (Sigstore, GitHub OIDC), by digest. The release workflow pin moves to `WYRE-AI/reusable-workflows@4c8ca03`, and the caller grants `actions: read` where it was missing. See "Verifying the image" in the README.

### Fixed

- **The HTTP transport no longer exits on a malformed request (WYREAI-741).** The request
  target was parsed against the client-supplied `Host` header, and a value that does not parse
  (or a target such as `//`) threw inside the request listener before authentication. The
  target is now parsed against a fixed base, so `Host` is no longer consulted, and a target
  that still cannot be parsed gets a `400` JSON response while the server keeps running.

### Added

- Initial v1 release: 10 read-only, non-credential-exposing tools covering customers, customer account metadata/counts, the tenant event log and event types, tenant company data, and JIT (Just-In-Time) account/policy status. OAuth2 authorization_code (`offline_access`) authentication, exchanged and refreshed by the WYRE Conduit gateway. See README's Scope section for the full list of deliberately excluded password/OTP/provisioning endpoints.
