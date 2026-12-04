# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.0.0 — 2026-12-04

### Removed

- **Breaking:** `client.hmrc_vat` (`HmrcVat`, `AsyncHmrcVat`): the API deleted
  `/v1/hmrc-vat/*`.
- **Breaking:** `client.individual_insolvency` (`IndividualInsolvency`,
  `AsyncIndividualInsolvency`) and `screen_company()`: the API deleted
  `/v1/individual-insolvency/screen-company`.
- **Breaking:** `news.status()`: `/v1/news/status` is no longer served.
- **Breaking:** `client.docs` (`Docs`, `AsyncDocs`) and `docs.ask()`: `POST /v1/docs/ask` is
  hidden from the public schema and needs a signed-in browser user.
- **Breaking:** the `fca_frn` parameter on `analysis.company()` and `reports.data()`, and
  the `fca` context key. FCA Register data is for signed-in website sessions only (FCA
  terms). API callers get FCA results through `kyc.assess(confirmed_fca_frn=...)`, which
  returns them in the assessment's `fca_summary`.
- **Breaking:** the `Assessment.vat_summary` and `Assessment.individual_insolvency_summary`
  fields. The backend no longer sends them, so they always read as empty, which looked like
  "nothing found". A payload that still carries them parses fine; the values are on `raw`.
- `individual_insolvency` is no longer a documented `reports.data()` section (the backend
  drops it silently).

### Added

- `companies.charge_filings()`, `companies.parent_registers()` (Professional),
  `sanctions.screen_company()`, `news.screen_entities()` (Professional),
  `news.search_entities_result()`, `news.resolved_links()` (1 to 200 URLs, otherwise
  `ValueError`) and the new `client.sector_registries.variant_search()` namespace
  (`gambling`, `hmrc_mlr`, `sra`, `cqc`; anything else raises `ValueError`). Each has an
  `Async` twin.
- `kyc.assess()` takes `fresh`, `sector_registries`, `listed_overseas_entities`,
  `not_listed_overseas_entities`, `confirmed_overseas_entity_links`,
  `dismissed_overseas_entity_links`, `purpose` and `purpose_text`.
- `companies.psc_chain_tree()` takes `confirmed_overseas_entity_links` and
  `dismissed_overseas_entity_links`.
- `purpose` and `purpose_text` on `sanctions.screen`, `entities` and `screen_names`;
  `news.search_names`, `search_entities` and `screen_company`;
  `offshore_leaks.screen_names`, `screen_company` and `node`;
  `companies.disqualifications` and `officer_disqualification`; and, as body fields,
  `analysis.company` and `reports.data`.
- Optional `company_number` (a query parameter, also on POST methods) on `sanctions.screen`,
  `entities` and `screen_names`; `news.search_names` and `search_entities`; and
  `offshore_leaks.screen_names` and `node`.
- `news.search_entities()` entities may carry `group` (`"company"` or `"people"`) and
  `sources`, and the call takes `wait_seconds` (1 to 30). With it the response has a
  `status` of `done` or `pending`; finish a pending one with
  `news.search_entities_result(search_id)`. Bad values raise `ValueError`.
- `RuleStatus.TO_REVIEW` (the rule fired, but every flag it raised is an unconfirmed
  possible match awaiting an analyst; not counted as a failed check) and
  `RuleStatus.UNKNOWN`.
- `RuleResult.not_evaluated_kind`: a plain string (`pending_extraction`, `needs_plan`,
  `unavailable`, `not_configured`, `not_run`, or `None`).
- `Assessment.cached`, `scope`, `people_screening`, `people_screening_off` and
  `lower_risk_factors`. `scope == "ch_only"` is a Companies House-only run whose other
  screens were not run: not a clean result for them. `overseas_links_summary`,
  `psc_chain_listed_top`, `officer_appointment_group_share` and `data_fetched_at_by_source`
  stay on `raw`.
- `kyccentral.PURPOSES`: the values accepted for `purpose` on screening calls.

### Changed

- Docs: these routes now need an API key, so they are no longer listed as anonymous:
  `sanctions.screen`, `entities`, `screen_names`; `offshore_leaks.screen_company`, `node`,
  `screen_names`; and `companies.charge_registrations`. `companies.psc_chain_tree` needs a
  Professional subscription. Sanctions and Offshore Leaks `status` / `meta` stay anonymous.
  Anonymous `companies.get` and dossier calls return the database copy only, with the
  fields that were not loaded named in `_live_fields_not_loaded`.
- Docs: person-screening routes can answer 403 with
  `{"detail": {"code": "people_screening_off", "reason": ..., "role": ...}}`, surfaced as
  `PermissionDeniedError` with the body on `.body` (README has an example). Company-mode
  routes report `people_not_screened`; `sanctions.screen` and `entities` report
  `people_excluded` / `people_excluded_reason`. `sanctions.screen` answers 422 for a name
  under 3 letters or one made only of generic words.
- Docs: a queued assessment can only be polled with the key or account that started it
  (anyone else gets 404 "Job not found or expired"), and a full assessment queue answers an
  API-key caller with 429 and `Retry-After` rather than 202.
- Docs: adverse-media articles no longer carry `snippet` or `description`, and gain
  `age_band` and `name_match_in`. Charity routes can answer 503 "<Name> lookups are
  switched off.".

- **Behaviour change:** an unrecognised or missing rule status now maps to
  `RuleStatus.UNKNOWN` instead of `NOT_EVALUATED`, matching how unknown severities fail
  safe. Code that treated `NOT_EVALUATED` as the catch-all should handle `UNKNOWN`.
- `Assessment.is_partial` is unchanged: `scope == "ch_only"` and `people_screening_off` are
  not counted as partial, but they still mean those screens did not run. The docstrings
  for `is_partial` and `is_clear` say so; `is_clear` only means no flags were raised.

- **Behaviour change in the API:** `kyc.assess()` no longer checks the FCA register by
  default. It needs `confirmed_fca_frn` or `"fca"` in `sector_registries`;
  `fca_not_applicable=True` now means "do not check FCA". `confirmed_media_urls` and
  `dismissed_media_urls` also accept an article key.

- Docs for `analysis.company()` and `reports.data()` now name `context.adverse_media_review`;
  the old `context.adverse_media` key is silently ignored. The `reports.data()` default
  sections are `assessment`, `company_data`, `sanctions`.

## 0.11.0 — 2026-10-02

### Security

- Redirects are no longer followed. `X-API-Key` is a custom header that the HTTP stack
  forwarded on cross-origin redirects, so a redirect to another host could leak the key. A
  3xx now raises a status error carrying the `Location` header.

### Removed

- The `fca` namespace (`client.fca`, `Fca`, `AsyncFca`): the API now serves `/v1/fca/*` to
  signed-in sessions only, so every call returned 401.

### Changed

- Advanced-search `company_status` / `company_type` / `sic_codes` take a single string (the
  API never accepted several; a list silently applied one value).
- `sanctions.screen` `threshold` is an integer from 1 to 100 (it was documented wrongly as
  0-1).
- `charity.get` `suffix` is an integer.
- Confirming an adverse-media article no longer raises its severity (API behaviour; docs
  corrected).
- An unrecognised severity or risk level now maps to a new `unknown` level that ranks above
  `critical`, instead of `low`, so a value this version doesn't know is never filtered out
  by `flags_at_or_above`. The original string is still on `raw`.
- A `Retry-After` longer than 8 seconds is no longer cut to 8 seconds and retried (which
  almost always hit the limit again); the rate-limit error is returned straight away with
  `.retry_after` set.
- POST requests (AI analysis, docs assistant, batch screening) are no longer retried after
  a timeout or a 500/502/504, which could send a billed LLM call more than once. They are
  retried only when the connection was never established, or on 429/503 with Retry-After.

### Added

- `unavailable_services` and `psc_chain_depth_capped` on the assessment.
- Five new `kyc.assess` options: `dismissed_media_urls`, `dismissed_leak_ids`,
  `confirmed_officer_company_links`, `confirmed_fca_frn` and `fca_not_applicable`.
- `companies.officer_company_matches`, `companies.charge_registrations`,
  `companies.extract_charge_registration` (Professional), `analysis.charge_registration`
  and `reports.data`.
- `ServiceUnavailableError.retry_after`, parsed from the `Retry-After` header like
  `RateLimitError.retry_after`.
- Per-call `timeout` option on the AI endpoints, defaulting to 120 s (or the client
  timeout, if longer).

### Fixed

- `Assessment.is_partial` now counts `unavailable_services`.
- A clean `Assessment` (no flags) is now truthy; `__len__` made it falsy, so
  `if assessment:` misfired.
- An empty or whitespace-only API key (explicit or from `KYCCENTRAL_API_KEY`) is now treated
  as no key, instead of reporting the client as authenticated while sending no key.
- `poll_interval`/`poll_timeout` of zero or less are rejected up front instead of polling
  the jobs endpoint in a tight loop.

## 0.1.0 — 2026-08-13

First public release.

### Added

- `KYCCentral` and `AsyncKYCCentral` clients covering every documented `/v1` endpoint:
  companies, assessments, rules and rule sets, sanctions, adverse media, offshore leaks,
  FCA, GLEIF, individual insolvency, Charity Commission, HMRC VAT, FATF and offshore
  jurisdictions, AI analysis, the documentation assistant, and health.
- Typed `Assessment`, `RiskFlag` and `RuleResult` models, with severity helpers
  (`critical_flags`, `flags_at_or_above`, `has_flag`) and an `is_partial` check for
  results affected by an upstream timeout.
- Transparent polling of queued assessments: a `202 Accepted` job response is polled to
  completion and returned as a finished `Assessment`. Opt out with `wait=False`.
- Typed exception hierarchy under `KYCCentralError`, with `RateLimitError.retry_after`
  and structured validation errors on `UnprocessableEntityError.body`.
- Automatic retries with exponential backoff and jitter for timeouts, connection errors
  and retryable statuses, honouring `Retry-After`. Client errors are never retried.
- API key resolution from `KYCCENTRAL_API_KEY`, base URL from `KYCCENTRAL_BASE_URL`.
- Anonymous use for endpoints that permit it, so the library can be tried without an
  account.
- Full type hints and a `py.typed` marker.
