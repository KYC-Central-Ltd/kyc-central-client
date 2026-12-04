# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.0.0 — 2026-12-04

### Removed

- **Breaking:** the `hmrcVat` namespace (`status`, `check`); `/v1/hmrc-vat/*` was deleted
  from the API.
- **Breaking:** the `individualInsolvency` namespace (`screenCompany`); the route was
  deleted from the API.
- **Breaking:** `news.status()`; `/v1/news/status` is no longer served.
- **Breaking:** the `docs` namespace (`docs.ask`, `DocsAskOptions`, `DocsTurn`). The route
  is hidden from the schema and needs a signed-in browser user.
- **Breaking:** the `fcaFrn` option on `analysis.company` and `reports.data`, and the
  `fca` context key. FCA Register data is for signed-in website sessions only (FCA terms).
  API callers get FCA results through `kyc.assess({ confirmedFcaFrn })`, which returns
  them in `fcaSummary`.
- **Breaking:** `Assessment.vatSummary` and `Assessment.individualInsolvencySummary`. The
  backend no longer sends them, so they always read as empty, which looked like "nothing
  found". A payload that still carries `vat_summary` parses fine; the value is only on `raw`.
- `individual_insolvency` is no longer a documented `reports.data` section; the backend
  drops it silently. The default sections are `assessment,company_data,sanctions`.

### Added

- `criticalFlags()` and `highFlags()` helpers.
- Assessment fields `cached`, `scope`, `peopleScreening`, `peopleScreeningOff` and
  `lowerRiskFactors`; `RuleResult.notEvaluatedKind`; rule statuses `'to_review'` and
  `'unknown'`. `isPartial` is unchanged: `scope === 'ch_only'` and `peopleScreeningOff`
  are not counted as partial, but they mean those screens did not run, so an absent flag
  there is not a clean result. `isClear` only means no flags were raised.
- `kyc.assess` options `fresh`, `sectorRegistries`, `listedOverseasEntities`,
  `notListedOverseasEntities`, `confirmedOverseasEntityLinks`,
  `dismissedOverseasEntityLinks`, `purpose` and `purposeText`; each is sent only when set.
- `confirmedOverseasEntityLinks` / `dismissedOverseasEntityLinks` on
  `companies.pscChainTree`.
- `purpose` / `purposeText` on `sanctions.screen`, `sanctions.entities`,
  `sanctions.screenNames`, `news.searchNames`, `news.searchEntities`, `news.screenCompany`,
  `offshoreLeaks.screenNames`, `offshoreLeaks.screenCompany`, `offshoreLeaks.node`,
  `companies.disqualifications` and `companies.officerDisqualification` (query), and on
  `analysis.company` and `reports.data` (body).
- `companyNumber` (the company the lookup is about, a query parameter even on POST) on
  `sanctions.screen`, `sanctions.entities`, `sanctions.screenNames`, `news.searchNames`,
  `news.searchEntities`, `offshoreLeaks.screenNames` and `offshoreLeaks.node`.
- `news.searchEntities`: optional `group` (`company` or `people`) and `sources` on each
  entity, and `waitSeconds` (1 to 30). With `waitSeconds` the response has `status` of
  `done` or `pending`; finish a pending one with `news.searchEntitiesResult`.
- `companies.chargeFilings` and `companies.parentRegisters` (Professional;
  `confirmedOverseasEntityLinks` / `dismissedOverseasEntityLinks`).
- `sanctions.screenCompany` (needs a key; the response has `people_not_screened`).
- `news.screenEntities` (Professional), `news.searchEntitiesResult` and
  `news.resolvedLinks` (1-200 URLs, from cache only).
- `sectorRegistries.variantSearch(registry, companyNumber)`, with `registry` one of
  `gambling`, `hmrc_mlr`, `sra`, `cqc` (checked client-side). Anonymous allowed; 24/min
  per IP, 60/min per key.
- `PURPOSES`, `Purpose` and `PurposeOptions` exports.

### Fixed

- `QueuedJob.status` now includes `'unknown'`.

### Changed

- Docs only: sanctions `screen` / `entities` / `screenNames`, Offshore Leaks
  `screenCompany` / `node` / `screenNames`, `companies.chargeRegistrations` and
  `companies.pscChainTree` need an API key (the last also Professional) and are no longer
  listed as anonymous; anonymous `companies.get` / `dossier` return the database copy only
  (`_live_fields_not_loaded`); person-screening routes can answer 403
  `people_screening_off` (with an example); company-mode routes report
  `people_not_screened`, and sanctions `screen` / `entities` report `people_excluded`;
  queued assessments can only be polled by the key that started them, and a full queue
  answers 429 with `Retry-After`; adverse-media articles no longer carry `snippet` /
  `description` and gain `age_band` and `name_match_in`; charity routes can answer 503
  when the operator disables the registry.
- **Behaviour change:** an unrecognised or missing rule status now maps to `'unknown'`
  instead of `'not_evaluated'`, to match how severities fail safe.
- **Breaking default change:** the API no longer checks FCA by default in `kyc.assess`.
  It needs `confirmedFcaFrn` or `'fca'` in `sectorRegistries`. `fcaNotApplicable` means
  "do not check FCA".
- `confirmedMediaUrls` and `dismissedMediaUrls` also accept an adverse-media article key.
- `companies.pscChainTree`, `sanctions.screen`, `sanctions.entities` and
  `sanctions.screenNames` now take options for the new parameters below.
- Docs for `reports.data` and `analysis.company` now name `context.adverse_media_review`;
  the old `context.adverse_media` key is silently ignored by the API.

## 0.11.0 — 2026-10-02

### Security

- Redirects are no longer followed. `X-API-Key` is a custom header that the HTTP stack
  forwarded on cross-origin redirects, so a redirect to another host could leak the key.
  A 3xx now raises a status error carrying the `Location` header.

### Removed

- The `fca` namespace (the API now serves `/v1/fca/*` to signed-in sessions only, so every
  call returned 401). FCA results still arrive in `Assessment.fcaSummary`.

### Added

- `unavailableServices` and `pscChainDepthCapped` on the assessment.
- Five new `kyc.assess` options: `dismissedMediaUrls`, `dismissedLeakIds`,
  `confirmedOfficerCompanyLinks`, `confirmedFcaFrn` and `fcaNotApplicable`.
- `companies.officerCompanyMatches`, `companies.chargeRegistrations`,
  `companies.extractChargeRegistration` (Professional) and `analysis.chargeRegistration`.
- `reports.data`, the full report as JSON (`POST /billing/report-data`).
- `ServiceUnavailableError` carries `retryAfter`, as `RateLimitError` does.
- Per-call `timeoutMs` option on the AI endpoints, defaulting to 120 s (or the client
  timeout, if longer).
- `RiskFlag.raw` and `RuleResult.raw` hold each entry's untouched payload, as in the
  Python and Elixir clients.
- Requests from Node, Deno and Bun now send `User-Agent: kyccentral-js/<version> (…)`,
  as the Python and Elixir clients do. Browsers and unidentified runtimes are
  unchanged, because `User-Agent` there is forbidden or would need CORS approval.

### Changed

- `companies.advancedSearch` `companyStatus` / `companyType` / `sicCodes` take a single
  string (the API never accepted several; an array silently applied one value).
- `sanctions.screen` `threshold` is an integer 1-100 (documented wrongly as 0-1).
- `charity.get` `suffix` is a number.
- Confirming an adverse-media article no longer raises its severity (API behaviour; docs
  corrected).
- An unrecognised severity or risk level now maps to a new `unknown` level that ranks
  above `critical`, instead of `low`, so a value this version doesn't know is never
  filtered out by `flagsAtOrAbove`. The original string is still on `raw`.
- A `Retry-After` longer than 8 seconds is no longer cut to 8 seconds and retried
  (which almost always hit the limit again); the rate-limit error is returned straight
  away with `.retryAfter` set.
- POST requests (AI analysis, docs assistant, batch screening) are no longer retried
  after a timeout or a 500/502/504, which could send a billed LLM call more than once.
  They are retried only when the connection was never established, or on 429/503 with
  `Retry-After`.
- **Breaking:** Node 18 (end of life since April 2025) and Node 20 (end of life since
  April 2026) are no longer supported; the package now requires Node 22 or later.
  Dropping Node 18 removes a fallback that leaked abort listeners on a long-lived shared
  `signal`. Node 20 goes because the test tooling no longer runs on it, so the package
  can no longer be verified there.

### Fixed

- `isPartial` now counts `unavailableServices`.
- Response bodies of retried requests are now released, so a burst of 5xx responses can
  no longer exhaust the connection pool, and a timeout while reading the body raises
  `APITimeoutError` instead of a raw `DOMException`.
- An empty or whitespace-only API key (explicit or from `KYCCENTRAL_API_KEY`) is now
  treated as no key, instead of reporting the client as authenticated while sending no
  key.
- `pollIntervalMs`/`pollTimeoutMs` of zero or less are rejected up front instead of
  polling the jobs endpoint in a tight loop.
- `null` or non-object entries in `flags`/`rule_results` are dropped instead of becoming
  empty `low` flags.

## 0.1.0 — 2026-08-13

First public release.

### Added

- `KYCCentral` client covering every documented `/v1` endpoint: companies, assessments,
  rules and rule sets, sanctions, adverse media, offshore leaks, FCA, GLEIF, individual
  insolvency, Charity Commission, HMRC VAT, FATF and offshore jurisdictions, AI analysis,
  the documentation assistant, and health.
- Typed `Assessment`, `RiskFlag` and `RuleResult` shapes, with helper functions
  (`isClear`, `isPartial`, `flagsAt`, `flagsAtOrAbove`, `hasFlag`, `findFlag`) that keep
  the assessment a plain, serialisable object.
- Transparent polling of queued assessments: a `202 Accepted` job response is polled to
  completion and resolved as a finished `Assessment`. Opt out with `wait: false`.
- Typed error hierarchy under `KYCCentralError`, with `RateLimitError.retryAfter` and
  structured validation errors on `UnprocessableEntityError.body`.
- Automatic retries with exponential backoff and jitter for timeouts, connection errors
  and retryable statuses, honouring `Retry-After`. Client errors are never retried, and
  a caller-initiated abort is never retried either.
- `AbortSignal` support on every method, combined with the client's own timeout.
- Custom `fetch` injection for proxying, tracing and tests.
- API key resolution from `KYCCENTRAL_API_KEY`, base URL from `KYCCENTRAL_BASE_URL`,
  guarded so the package still loads in runtimes with no `process`.
- Anonymous use for endpoints that permit it, so the library can be tried without an
  account.
- Zero runtime dependencies; ESM and CJS builds with TypeScript declarations.
