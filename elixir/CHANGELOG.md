# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.0.0 — 2026-12-04

### Removed

- **Breaking.** `KYCCentral.HMRCVat` (`status/1`, `check/2`): the `/v1/hmrc-vat/*` routes
  were deleted from the API.
- **Breaking.** `KYCCentral.IndividualInsolvency` (`screen_company/2`): the
  `/v1/individual-insolvency/screen-company` route was deleted.
- **Breaking.** `News.status/1`: `/v1/news/status` is no longer served.
- **Breaking.** `KYCCentral.Docs` (`ask/3`, `POST /v1/docs/ask`): the route is now hidden
  from the schema and needs a signed-in browser user.
- **Breaking.** The `:fca_frn` option of `Analysis.company/3` and `Reports.data/3`, and
  the `fca` context key. FCA Register data is for signed-in website sessions only (FCA
  terms). API callers get FCA results from `KYC.assess/3` with `:confirmed_fca_frn`,
  returned in the assessment's `fca_summary`.
- **Breaking.** The `:vat_summary` and `:individual_insolvency_summary` fields of
  `KYCCentral.Assessment`. The backend no longer sends them, so they always read as
  empty, which looks like "nothing found". A payload that still carries them parses
  fine; the values are reachable on `:raw` only.
- `individual_insolvency` from the documented `Reports.data/3` `:sections`; the backend
  now drops it silently. The default sections are `assessment`, `company_data` and
  `sanctions`.

### Added

- `Companies.charge_filings/2` (`GET /companies/{n}/charges/filings`) and
  `Companies.parent_registers/3` (`GET /companies/{n}/ownership/parent-registers`, with
  `:confirmed_overseas_entity_links` / `:dismissed_overseas_entity_links`).
- `Sanctions.screen_company/3` (`GET /sanctions/screen-company`, needs a key). The
  response carries `people_not_screened`; a non-zero count is not a clean result.
- `News.screen_entities/3`, `News.search_entities_result/2` and `News.resolved_links/2`
  (1 to 200 urls, validated client-side).
- `KYCCentral.SectorRegistries.variant_search/3`; `registry` is validated against
  `gambling`, `hmrc_mlr`, `sra`, `cqc`.
- `KYCCentral.RuleResult` statuses gain `:to_review` (the rule fired, but every flag it
  raised is an unconfirmed possible match awaiting an analyst; not a failed check) and
  `:unknown`, and the struct gains `:not_evaluated_kind` (a plain string, e.g.
  `"pending_extraction"`, `"needs_plan"`, `"unavailable"`, `"not_configured"`,
  `"not_run"`, or `nil`).
- `KYCCentral.Assessment` gains `:cached`, `:scope` (`"full"` or `"ch_only"`; a
  `ch_only` run did not run sanctions, adverse media, FCA, GLEIF or Offshore Leaks),
  `:people_screening`, `:people_screening_off` and `:lower_risk_factors`.

### Changed

- **Behaviour change:** an unrecognised or missing rule status now maps to `:unknown`
  instead of `:not_evaluated`, matching how severities fail safe. Code that treated
  `:not_evaluated` as the catch-all should handle `:unknown`.
- `Assessment.partial?/1` is unchanged: `scope == "ch_only"` and `people_screening_off`
  are not counted as partial (they describe what was asked for, not what failed), but
  they still mean those screens did not run. `Assessment.clear?/1` only means no flags
  were raised.
- **Breaking default change (API):** FCA is no longer checked by `KYC.assess/3` by
  default. It needs `:confirmed_fca_frn` or `"fca"` in `:sector_registries`.
  `:fca_not_applicable` now means "do not check FCA".
- `:confirmed_media_urls` and `:dismissed_media_urls` also accept an article key.
- `KYC.assess/3` gains `:fresh`, `:sector_registries`, `:listed_overseas_entities`,
  `:not_listed_overseas_entities`, `:confirmed_overseas_entity_links`,
  `:dismissed_overseas_entity_links`, `:purpose` and `:purpose_text`.
- `Companies.psc_chain_tree/3` takes `:confirmed_overseas_entity_links` and
  `:dismissed_overseas_entity_links`.
- `:purpose` and `:purpose_text` (see `KYCCentral.purposes/0`) on `Sanctions.screen/3`,
  `entities/2`, `screen_names/3`, `News.search_names/3`, `search_entities/3`,
  `screen_company/3`, `OffshoreLeaks.screen_names/3`, `screen_company/3`, `node/3`,
  `Companies.disqualifications/3` and `officer_disqualification/4` (query), and
  `Analysis.company/3` and `Reports.data/3` (body). Not validated client-side.
- `:company_number` (the company the lookup is about) on `Sanctions.screen/3`,
  `entities/2`, `screen_names/3`, `News.search_names/3`, `search_entities/3`,
  `OffshoreLeaks.screen_names/3` and `node/3`. For the POST calls it is a query
  parameter, not a body field.
- `News.search_entities/3`: entities may carry `:group` (`"company"` or `"people"`) and
  `:sources`, and `:wait_seconds` (1 to 30) makes the call answer `done` or `pending`;
  finish a pending search with `News.search_entities_result/2`.
- New `KYCCentral.purposes/0`.
- Arities that gained an `opts` argument keep their old arity as a default, so existing
  calls are unaffected.

### Fixed

- `Assessment.rank/1` ranks an unrecognised severity above `:critical`, the same as
  `:unknown`, instead of 0.
- The `Assessment` `@type t` now lists every struct field, including the new ones.
- Added `Assessment.critical_flags/1` and `Assessment.high_flags/1`, mirroring the
  Python client's `critical_flags` and `high_flags`.
- Docs now say which routes need a key (sanctions `screen`/`entities`/`screen_names`,
  Offshore Leaks `screen_names`/`screen_company`/`node`,
  `Companies.charge_registrations/2`; `psc_chain_tree/3` needs Professional), that
  anonymous `Companies.get/2` and `dossier/2` return the database copy only
  (`_live_fields_not_loaded`), that person-screening routes can answer 403
  `people_screening_off`, that a queued job can only be polled by its starter and a full
  queue answers 429, that adverse-media articles no longer carry `snippet` or
  `description` and gain `age_band` and `name_match_in`, and that charity routes can
  answer 503 when switched off.
- Docs for `Reports.data/3` and `Analysis.company/3` now name `context.adverse_media_review`;
  the old `context.adverse_media` key is silently ignored by the API.

## 0.11.0 — 2026-10-02

### Security

- Redirects are no longer followed. `X-API-Key` is a custom header that the HTTP stack
  forwarded on cross-origin redirects, so a redirect to another host could leak the key.
  A 3xx now raises a status error carrying the `Location` header.

### Removed

- The `KYCCentral.FCA` module (the API now serves `/v1/fca/*` to signed-in sessions
  only, so every call returned 401).

### Changed

- `Companies.advanced_search/2` `:company_status` / `:company_type` / `:sic_codes` take a
  single string (the API never accepted several; a list silently applied one value).
- `Sanctions.screen/3` `:threshold` is an integer 1-100 (documented wrongly as 0-1).
- `Charity.get/3` `:suffix` is an integer.
- Confirming an adverse-media article no longer raises its severity (API behaviour; docs
  corrected).
- An unrecognised severity or risk level now maps to a new `:unknown` level that ranks
  above `:critical`, instead of `:low`, so a value this version doesn't know is never
  filtered out by `flags_at_or_above/2`. The original string is still on `:raw`.
- A `Retry-After` longer than 8 seconds is no longer cut to 8 seconds and retried (which
  almost always hit the limit again); the rate-limit error is returned straight away with
  `:retry_after` set.
- POST requests (AI analysis, docs assistant, batch screening) are no longer retried
  after a timeout or a 500/502/504, which could send a billed LLM call more than once.
  They are retried only when the connection was never established, or on 429/503 with
  `Retry-After`.

### Added

- `unavailable_services` and `psc_chain_depth_capped` on `KYCCentral.Assessment`.
- Five new `KYC.assess/3` options: `:dismissed_media_urls`, `:dismissed_leak_ids`,
  `:confirmed_officer_company_links`, `:confirmed_fca_frn` and `:fca_not_applicable`.
- `Companies.officer_company_matches/2`, `Companies.charge_registrations/2`,
  `Companies.extract_charge_registration/3`, `Analysis.charge_registration/4` and
  `Reports.data/3` (`KYCCentral.Reports`, `POST /billing/report-data`).
- 503 errors carry `:retry_after`, as 429 errors already did.
- Per-call `:receive_timeout` option on the AI endpoints (`Analysis.company/3`,
  `Analysis.adverse_media_overview/3`, `Analysis.filing_extract/4`, `Docs.ask/3`),
  defaulting to 120 s (or the client timeout, if longer).

### Fixed

- `Assessment.partial?/1` now counts `unavailable_services`.
- `:poll_interval`/`:poll_timeout` of zero or less (or not an integer) are rejected up
  front instead of polling the jobs endpoint in a tight loop.
- `KYC.assess(client, "")` (or a whitespace-only company number) now fails validation
  with `:invalid_argument` and makes no request, as in the Python and JavaScript clients.
- A numeric `job_id` in a `202` assessment response is now polled instead of failing
  with `:invalid_argument`.
- Path parameters containing a space are now encoded as `%20` rather than `+`.
- An empty or whitespace-only API key (explicit or from `KYCCENTRAL_API_KEY`) is now
  treated as no key, instead of reporting the client as authenticated while sending no
  key.
- The package no longer lists the test-only `:excoveralls` in `extra_applications`.
  In 0.10.0 this stopped any application depending on `kyccentral` from starting
  (`Could not start application excoveralls`). CI now starts the library from a
  fresh consumer project to catch this class of mistake.

## 0.1.0 — 2026-08-13

First public release.

### Added

- `KYCCentral.new/1` plus resource modules covering every documented `/v1` endpoint:
  `Companies`, `KYC`, `Jobs`, `RuleSets`, `Rules`, `Sanctions`, `News`, `OffshoreLeaks`,
  `FCA`, `GLEIF`, `IndividualInsolvency`, `Charity`, `HMRCVat`, `Jurisdictions`,
  `OffshoreJurisdictions`, `Analysis`, `Docs`, and health.
- `KYCCentral.Assessment` struct with `RiskFlag` and `RuleResult`, atom severities and
  statuses, and helpers: `clear?/1`, `partial?/1`, `flags_at/2`, `flags_at_or_above/2`,
  `has_flag?/2`, `flag/2`, `rules_with_status/2`.
- Transparent polling of queued assessments: a `202 Accepted` job response is polled to
  completion and returned as a finished `Assessment`. Opt out with `wait: false`.
- `KYCCentral.Error`, a single exception struct carrying a `:kind` atom, so failures
  pattern-match without a tree of exception modules. Includes `:retry_after` on rate
  limits and flattened FastAPI validation detail.
- Automatic retries with exponential backoff and jitter for timeouts, connection errors
  and retryable statuses, honouring `Retry-After`. Client errors are never retried.
- Default transport on OTP's `:httpc` with TLS verification configured explicitly
  (`verify_peer`, OS trust store, hostname checking, TLS 1.2/1.3), leaving Jason as the
  only runtime dependency.
- `:http` option to swap in Req, Finch, Tesla or a test stub.
- API key resolution from `KYCCENTRAL_API_KEY`, base URL from `KYCCENTRAL_BASE_URL`.
- Anonymous use for endpoints that permit it, so the library can be tried without an
  account.
