# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning.

## [Unreleased]

## [1.0.1] - 2026-02-15

### Added

- Professionalized project README with clearer value proposition and workflows
- GitHub Pages marketing/docs site under `docs/`
- GitHub Pages deployment workflow (`.github/workflows/pages.yml`)
- Open-source governance files (`SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`)
- Dependabot configuration and issue templates
- CI packed-install smoke test for `argus-review`

### Changed

- CLI bin now runs compiled JS directly
- CLI version now sourced from package metadata
- VSCode workspace test script now degrades gracefully until a harness is added
- Hardened key `gh` invocations to argument-based execution (no shell interpolation)

## [1.0.0] - 2026-02-15

### Added

- Initial public release of Argus CLI and VSCode extension workspace
