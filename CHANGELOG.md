# Changelog

All notable changes to this project will be documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed
- The app is now called Swipe In, with a new icon, title and launch screen. The app IDs, web address and saved settings keep their old names so nothing breaks for existing users.
- New light and dark colours taken from the logo.
- New login page: continue with Google or email.
- New background drawings on the season and highlight cards, in the style of the logo.

### Added
- "Forgot password?" on the login page sends a reset link.
- Documentation set under `docs/`.
- Vitest unit testing setup with first specs for utils & i18n.
- Firebase rules testing harness using `@firebase/rules-unit-testing`.
- Playwright e2e scaffold with a smoke spec.
- GitHub Actions CI workflow (lint + unit + rules + e2e).
- Hurricane swirl animation for the Squad Up button on TeamsPage.
- Rank carousel now switches the active group when swiping.
