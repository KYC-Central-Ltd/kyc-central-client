<div align="center">

# KYC Central — JavaScript & TypeScript client

**UK company KYC and AML risk assessment, from one API call.**

[![npm](https://img.shields.io/npm/v/@kyccentral/sdk.svg)](https://www.npmjs.com/package/@kyccentral/sdk)
[![CI](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-javascript.yml/badge.svg)](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-javascript.yml)
[![Types](https://img.shields.io/npm/types/@kyccentral/sdk.svg)](https://www.npmjs.com/package/@kyccentral/sdk)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Website](https://kyccentral.co.uk) · [API reference](https://kyccentral.co.uk/api-docs) · [Get an API key](https://kyccentral.co.uk/account) · [Other clients](#other-languages)

</div>

---

Screen a UK company against Companies House, the FCA Register, GLEIF, the Insolvency
Service, OFAC / UN / UK / EU sanctions lists, adverse media and the ICIJ Offshore Leaks
database — then run a configurable rule engine over the result and get back a structured
list of risk flags.

```ts
import { KYCCentral, flagsAtOrAbove } from '@kyccentral/sdk';

const client = new KYCCentral(); // reads KYCCENTRAL_API_KEY
const assessment = await client.kyc.assess('00445790');

console.log(assessment.companyName, '→', assessment.riskLevel);
for (const flag of flagsAtOrAbove(assessment, 'high')) {
  console.log(`  [${flag.severity}] ${flag.code}: ${flag.description}`);
}
```

```
TESCO PLC → medium
  [high] ACCOUNTS_OVERDUE: Annual accounts are 42 days overdue.
```

**Zero runtime dependencies.** Built on the platform `fetch`, so it runs unchanged on
Node 22+, Deno, Bun, Cloudflare Workers, Vercel Edge and the browser. Ships ESM and CJS
builds with full TypeScript types.

## Contents

- [Install](#install)
- [Authentication](#authentication)
- [Quick start](#quick-start)
- [Working with an assessment](#working-with-an-assessment)
- [Error handling](#error-handling)
- [Retries, timeouts and cancellation](#retries-timeouts-and-cancellation)
- [Rate limits and plans](#rate-limits-and-plans)
- [API coverage](#api-coverage)
- [Using it in the browser](#using-it-in-the-browser)
- [Compliance notes](#compliance-notes)
- [Contributing](#contributing)

## Install

```bash
npm install @kyccentral/sdk
```

```bash
pnpm add @kyccentral/sdk    # or: yarn add @kyccentral/sdk
```

Requires Node 22 or later (or any runtime with a global `fetch`).

## Authentication

Generate a key in [Account settings](https://kyccentral.co.uk/account), then either set
an environment variable:

```bash
export KYCCENTRAL_API_KEY="your_key"
```

```ts
const client = new KYCCentral();
```

…or pass it explicitly:

```ts
const client = new KYCCentral({ apiKey: 'your_key' });
```

**A key is not always required.** Reference and lookup endpoints — company search,
company lookups, sanctions and Offshore Leaks `status` / `meta`, FATF jurisdictions,
sector-registry variant search, health — work anonymously at a lower rate limit, which
makes the library easy to try before you sign up. Assessments (`client.kyc.assess`), the
AI endpoints, sanctions `screen` / `entities` / `screenNames`, Offshore Leaks
`screenCompany` / `node` / `screenNames`, `companies.chargeRegistrations` and
`companies.pscChainTree` (Professional) need a key. Anonymous `companies.get` and
`companies.dossier` return the database copy only; the fields that were not loaded are
named in `_live_fields_not_loaded`.

## Quick start

```ts
import { KYCCentral, isPartial } from '@kyccentral/sdk';

const client = new KYCCentral();

// 1. Find the company
const results = await client.companies.search('tesco plc', { itemsPerPage: 5 });
const companyNumber = results.items[0].company_number;

// 2. Assess it
const assessment = await client.kyc.assess(companyNumber);

// 3. Act on the result
const critical = assessment.flags.filter((f) => f.severity === 'critical');
if (critical.length > 0) {
  console.log(
    'BLOCK — critical findings:',
    critical.map((f) => f.code),
  );
} else if (assessment.riskLevel === 'low' && !isPartial(assessment)) {
  console.log('Clear to onboard.');
} else {
  console.log('Refer for manual review.');
}
```

The client holds no connections of its own, so there is nothing to close. Construct one
per process and reuse it.

## Working with an assessment

`assess()` resolves to a typed `Assessment`, with camel-cased fields:

```ts
assessment.companyName; // "TESCO PLC"
assessment.riskLevel; // "medium"
assessment.flags; // [{ code: "ACCOUNTS_OVERDUE", severity: "high", description, raw }]
assessment.ruleResults; // every rule, including the ones that passed (each has `raw` too)
assessment.checkedAt; // when this assessment ran
assessment.dataFetchedAt; // how fresh the underlying registry data is
assessment.cached; // true when served from the result cache (checkedAt is the original run)
assessment.scope; // "full", or "ch_only" for a Companies House-only run
assessment.peopleScreening; // { roles: [...], declaration_id } - which people were screened
assessment.peopleScreeningOff; // true when no individual was screened
assessment.lowerRiskFactors; // non-scoring MLR 2017 reg 37(3) factors; never change riskLevel
```

`overseas_links_summary`, `psc_chain_listed_top`, `officer_appointment_group_share` and
`data_fetched_at_by_source` are not modelled; read them from `assessment.raw`.

A rule's `status` is `'passed'`, `'failed'`, `'not_evaluated'`, `'to_review'` or
`'unknown'`. `'to_review'` means the rule fired, but every flag it raised is an
unconfirmed possible match awaiting an analyst; it is not counted as a failed check. An
unrecognised or missing status maps to `'unknown'` (not `'not_evaluated'`), failing safe
like severities. `notEvaluatedKind` says why a rule did not run: `pending_extraction`
(re-run shortly), `needs_plan`, `unavailable`, `not_configured`, `not_run`, or null.

**`scope === 'ch_only'`** is a Companies House-only run: sanctions, adverse media, FCA,
GLEIF and Offshore Leaks were not run and their summaries are
`{ "available": false, "not_run": true }`. That is not a clean result for those screens.

Severities and risk levels are `'low'`, `'medium'`, `'high'`, `'critical'` or
`'unknown'`. `'unknown'` is a value this client version doesn't recognise; it ranks
above `'critical'` so `flagsAtOrAbove` never filters it out, and the original string is
on `raw`.

Helper functions keep the common checks short. They're free functions rather than
methods, so an `Assessment` stays a plain object — safe to put in React state, pass
through `structuredClone`, or `JSON.stringify` and back:

```ts
import {
  isClear,
  isPartial,
  flagsAt,
  flagsAtOrAbove,
  criticalFlags,
  highFlags,
  hasFlag,
  findFlag,
} from '@kyccentral/sdk';

isClear(assessment); // no flags raised (not proof that every screen ran)
flagsAt(assessment, 'critical'); // blockers
criticalFlags(assessment); // same as flagsAt(assessment, 'critical')
highFlags(assessment); // same as flagsAt(assessment, 'high')
flagsAtOrAbove(assessment, 'high'); // by severity
hasFlag(assessment, 'ACCOUNTS_OVERDUE'); // by code
findFlag(assessment, 'PSC_CHAIN_TOO_DEEP'); // -> RiskFlag | undefined
```

The evidence each rule was judged against is on the `*Summary` fields —
`officersSummary`, `pscSummary`, `sanctionsSummary`, `chargesSummary` and so on — and
the untouched response body is always on `assessment.raw`, so a field this client
version doesn't model yet is never lost.

### Partial results are marked as partial

An assessment fans out to a dozen upstream sources. When one is slow or down, the API
returns what it has and says so rather than silently reporting a clean result:

```ts
if (isPartial(assessment)) {
  console.warn(
    'Incomplete:',
    assessment.timedOutServices,
    assessment.unavailableServices,
    assessment.failedRules,
  );
}
```

**Treat `isPartial` as "not yet screened", not "clean".** An absent flag from a source
that timed out is not evidence of absence. `scope === 'ch_only'` and
`peopleScreeningOff` are not counted as partial, because they describe what was asked
for, not what failed. They still mean those screens did not run, so an absent flag there
is not evidence of a clean result: check them before relying on the result. `isClear`
only means no flags were raised.

Adverse-media articles carry no `snippet` or `description`; they do carry `age_band` and
`name_match_in`. Charity routes can answer 503 "<Name> lookups are switched off." when the
operator disables the registry.

### Confirming and dismissing noisy matches

Adverse media and Offshore Leaks matching is fuzzy, so a match starts as a
low-severity `*_UNCONFIRMED` flag. Once an analyst has reviewed a match, pass the
decision back:

```ts
await client.kyc.assess('00445790', {
  confirmedLeakIds: ['icij-node-12345'],
  dismissedLeakIds: ['icij-node-67890'],
  confirmedMediaUrls: ['https://news.example/article'],
  dismissedMediaUrls: ['https://news.example/unrelated'],
});
```

- A confirmed Offshore Leaks match raises `OFFSHORE_LEAKS_HIT` in place of the
  unconfirmed flag.
- A confirmed adverse-media article is recorded and passed to the AI analysis, but
  its flag stays low-severity: adverse media never rises above
  `ADVERSE_MEDIA_UNCONFIRMED`.
- A dismissed article or match drops its flag.

The same call takes confirmed identity links (`confirmedPscShareholderLinks` and
`confirmedOfficerCompanyLinks`) and the company's FCA status (`confirmedFcaFrn`, or
`fcaNotApplicable`). FCA Register data is for signed-in website sessions only, so
`confirmedFcaFrn` on `kyc.assess` is how API callers get FCA results: they come back in
`fcaSummary`. `analysis.company` and `reports.data` take no FCA parameter.

### Fresh runs, sector registries and overseas entities

`kyc.assess` takes `fresh: true` to bypass the result cache (a cached result comes back
with `cached` true and its original `checkedAt`). **FCA is no longer checked by
default:** it needs `confirmedFcaFrn` or `'fca'` in `sectorRegistries`
(`fca`, `gambling`, `hmrc_mlr`, `sra`, `cqc`; only listed registries are checked).
`fcaNotApplicable` means "do not check FCA". `confirmedMediaUrls` and `dismissedMediaUrls`
also accept an adverse-media article key. Overseas-entity decisions go in
`listedOverseasEntities`, `notListedOverseasEntities`, `confirmedOverseasEntityLinks` and
`dismissedOverseasEntityLinks`.

### Purpose of the lookup

Screening calls take `purpose` and `purposeText`: why individuals are being screened.
Values are `cdd_onboarding`, `ongoing_monitoring`, `counterparty_check`,
`sanctions_compliance`, `fraud_prevention` and `other` (exported as `PURPOSES`). `other`
requires `purposeText` (at most 300 characters). Without a purpose, the account's default
applies. A bad value gets a 422 with code `invalid_purpose`; the client does not validate
it. They are query parameters on the GET and batch calls and body fields on
`analysis.company` and `reports.data`. Several person-screening calls also take
`companyNumber`, the company the lookup is about (a query parameter, even on POST).

### Person screening can be switched off

The person-screening calls (`sanctions.screenNames`, `offshoreLeaks.screenNames`,
`offshoreLeaks.node`, `news.searchNames`, `companies.disqualifications` and
`companies.officerDisqualification`) can answer **403** with a body of
`{ "detail": { "code": "people_screening_off", "reason": ..., "role": ... } }`. It
surfaces as `PermissionDeniedError` with the body attached:

```ts
try {
  await client.sanctions.screenNames(['Jane Example']);
} catch (error) {
  if (
    error instanceof PermissionDeniedError &&
    error.body?.detail?.code === 'people_screening_off'
  ) {
    console.log('Person screening is off:', error.body.detail.reason, error.body.detail.role);
  } else {
    throw error;
  }
}
```

Company-mode routes (`sanctions.screenCompany`, `news.screenEntities`,
`offshoreLeaks.screenCompany`, `news.screenCompany`) report `people_not_screened` (an
integer): people who were shown but not screened, so a non-zero count is not a clean
result for them. `sanctions.screen` and `sanctions.entities` report `people_excluded` and
`people_excluded_reason`. `sanctions.screen` answers 422 for a name under 3 letters or
one made only of generic words.

### Queued assessments are handled for you

A cold assessment can take longer than a sensible HTTP timeout, so the API may answer
`202 Accepted` with a job id instead of holding the connection open. This client polls
the job and resolves with the finished assessment either way:

```ts
await client.kyc.assess('00445790'); // resolves when done
await client.kyc.assess('00445790', { pollTimeoutMs: 300_000 }); // allow longer
await client.kyc.assess('00445790', { wait: false }); // { job_id, status }
```

## Error handling

Every error inherits from `KYCCentralError`, so one `catch` handles transport failures
and API errors alike:

```ts
import {
  KYCCentralError,
  AuthenticationError,
  PermissionDeniedError,
  NotFoundError,
  RateLimitError,
  APIConnectionError,
} from '@kyccentral/sdk';

try {
  const assessment = await client.kyc.assess('00445790');
} catch (error) {
  if (error instanceof NotFoundError) {
    console.log('No such company.');
  } else if (error instanceof PermissionDeniedError) {
    console.log('Plan does not cover this:', error.detail); // usually needs Professional
  } else if (error instanceof RateLimitError) {
    console.log('Slow down — retry in', error.retryAfter, 'seconds');
  } else if (error instanceof AuthenticationError) {
    console.log('Check KYCCENTRAL_API_KEY.');
  } else if (error instanceof APIConnectionError) {
    console.log('Network problem reaching the API.');
  } else if (error instanceof KYCCentralError) {
    console.log('Unexpected API failure:', error.message);
  } else {
    throw error;
  }
}
```

| Class                                     | Status | Usual cause                                          |
| ----------------------------------------- | ------ | ---------------------------------------------------- |
| `BadRequestError`                         | 400    | Malformed request                                    |
| `AuthenticationError`                     | 401    | Missing or invalid API key                           |
| `PermissionDeniedError`                   | 403    | Endpoint needs an active Professional subscription   |
| `NotFoundError`                           | 404    | No such company, officer, charge, rule or rule set   |
| `UnprocessableEntityError`                | 422    | Failed the API's validation — see `.body`            |
| `RateLimitError`                          | 429    | Rate limit or monthly free quota — see `.retryAfter` |
| `ServerError` / `ServiceUnavailableError` | 5xx    | API or an upstream dependency failed                 |
| `APIConnectionError` / `APITimeoutError`  | —      | Never reached the API                                |
| `JobFailedError` / `JobTimeoutError`      | —      | A queued assessment failed or outran `pollTimeoutMs` |

Every `APIStatusError` carries `.statusCode`, `.detail`, `.body` and `.headers`.

Argument validation rejects rather than throwing synchronously, so a single `.catch()`
covers every failure mode:

```ts
client.sanctions.screenNames([]).catch((error) => console.log(error.message));
```

## Retries, timeouts and cancellation

GET requests retry timeouts, connection failures and retryable statuses (408, 429, 500,
502, 503, 504) twice by default, with exponential backoff plus jitter, honouring
`Retry-After`. POST requests (the AI endpoints, the docs assistant and batch screening)
are retried only when the connection was never established, or on 429/503 with a
`Retry-After` header, so a slow AI call is never sent twice. Client errors like 401, 403,
404 and 422 are never retried.

A `Retry-After` longer than 8 seconds is not waited out; the client surfaces the
rate-limit (or service-unavailable) error immediately with `.retryAfter` set so you can schedule the retry.

The AI endpoints (`analysis.company`, `analysis.adverseMediaOverview`,
`analysis.filingExtract`, `analysis.chargeRegistration`, `reports.data`) default to a 120 s timeout, or the client's
`timeoutMs` if that is longer. Override it per call:

```ts
await client.analysis.company('00445790', { timeoutMs: 180_000 });
```

```ts
const client = new KYCCentral({
  timeoutMs: 60_000, // per-request
  maxRetries: 5, // 0 disables retries entirely
});
```

Every method accepts an `AbortSignal`. A caller-initiated abort is never retried:

```ts
const controller = new AbortController();
setTimeout(() => controller.abort(), 5_000);

await client.companies.dossier('00445790', { signal: controller.signal });
```

Supply your own `fetch` for proxying, tracing or tests:

```ts
const client = new KYCCentral({
  fetch: (url, init) => {
    console.log('→', url);
    return fetch(url, init);
  },
});
```

The client never follows redirects (it passes `redirect: 'manual'`), so the API key is
never sent to another host; a 3xx surfaces as an `APIStatusError` with the `Location`
header. If you supply your own `fetch`, make sure it does not follow redirects, or at
least does not forward `X-API-Key` to another origin.

## Rate limits and plans

| Tier                      | Limit                                            |
| ------------------------- | ------------------------------------------------ |
| Anonymous                 | 30 requests / minute, per IP                     |
| Authenticated             | 120 requests / minute                            |
| Professional subscription | 60 assessments / minute, full endpoint access    |
| Free plan                 | A fixed number of assessments per calendar month |

Cached results and failed runs don't consume free-plan quota. Endpoints marked
**Professional** below reject with `PermissionDeniedError` without an active
subscription.

Batch endpoints exist precisely to stay inside these limits —
`client.sanctions.screenNames([...])` screens up to 500 names in a single request.

## API coverage

Every documented endpoint is available.

<details>
<summary><b>Companies</b> — <code>client.companies</code></summary>

| Method                                                     | Endpoint                                                         |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `search(q, opts?)`                                         | `GET /companies/search`                                          |
| `searchOfficers(q, opts?)`                                 | `GET /companies/search/officers`                                 |
| `advancedSearch(opts?)`                                    | `GET /companies/advanced-search`                                 |
| `get(companyNumber)`                                       | `GET /companies/{n}`                                             |
| `dossier(n)`                                               | `GET /companies/{n}/dossier`                                     |
| `officers(n)`                                              | `GET /companies/{n}/officers`                                    |
| `officerCompanyMatches(n)`                                 | `GET /companies/{n}/officer-company-matches`                     |
| `pscs(n)`                                                  | `GET /companies/{n}/persons-with-significant-control`            |
| `pscStatements(n)`                                         | `GET /companies/{n}/persons-with-significant-control-statements` |
| `pscChainDepth(n)`                                         | `GET /companies/{n}/psc-chain-depth`                             |
| `pscChainTree(n, opts?)` **Professional**                  | `GET /companies/{n}/psc-chain-tree`                              |
| `chargeFilings(n)`                                         | `GET /companies/{n}/charges/filings`                             |
| `charges(n)`                                               | `GET /companies/{n}/charges`                                     |
| `charge(n, chargeId)`                                      | `GET /companies/{n}/charges/{id}`                                |
| `chargeRegistrations(n)`                                   | `GET /companies/{n}/charges/registrations`                       |
| `insolvency(n)`                                            | `GET /companies/{n}/insolvency`                                  |
| `disqualifications(n)`                                     | `GET /companies/{n}/disqualifications`                           |
| `officerDisqualification(n, officerId)`                    | `GET /companies/{n}/officers/{id}/disqualification`              |
| `officerAppointments(officerId, opts?)`                    | `GET /companies/officers/{id}/appointments`                      |
| `filingHistory(n, opts?)` **Professional**                 | `GET /companies/{n}/filing-history`                              |
| `filingExtract(n, transactionId)` **Professional**         | `GET /companies/{n}/filing-history/{tx}/extract`                 |
| `statementOfCapital(n)` **Professional**                   | `GET /companies/{n}/statement-of-capital`                        |
| `parentRegisters(n, opts?)` **Professional**               | `GET /companies/{n}/ownership/parent-registers`                  |
| `extractChargeRegistration(n, chargeKey)` **Professional** | `POST /companies/{n}/charges/registration`                       |

`dossier()` returns profile, officers, PSCs, charges, insolvency and filings in one
request — cheaper than six separate calls.

</details>

<details>
<summary><b>Assessments and rules</b> — <code>client.kyc</code>, <code>client.ruleSets</code>, <code>client.rules</code></summary>

| Method                                      | Endpoint            |
| ------------------------------------------- | ------------------- |
| `kyc.assess(companyNumber \| { q }, opts?)` | `GET /kyc/assess`   |
| `ruleSets.list()`                           | `GET /rule-sets`    |
| `rules.list()`                              | `GET /rules`        |
| `rules.fields()`                            | `GET /rules/fields` |
| `jobs.get(jobId)`                           | `GET /jobs/{id}`    |

</details>

<details>
<summary><b>Screening</b> — <code>client.sanctions</code>, <code>client.news</code>, <code>client.offshoreLeaks</code></summary>

| Method                                                 | Endpoint                             |
| ------------------------------------------------------ | ------------------------------------ |
| `sanctions.status()`                                   | `GET /sanctions/status`              |
| `sanctions.meta()`                                     | `GET /sanctions/meta`                |
| `sanctions.screen(name, opts?)`                        | `GET /sanctions/screen`              |
| `sanctions.screenNames([…])`                           | `POST /sanctions/screen-names`       |
| `sanctions.screenCompany(n, opts?)`                    | `GET /sanctions/screen-company`      |
| `sanctions.entities(opts?)`                            | `GET /sanctions/entities`            |
| `news.searchNames([…])` **Professional**               | `POST /news/search-names`            |
| `news.searchEntities([…])` **Professional**            | `POST /news/search-entities`         |
| `news.screenCompany(n)` **Professional**               | `GET /news/screen-company`           |
| `news.screenEntities(n, opts?)` **Professional**       | `GET /news/screen-entities`          |
| `news.searchEntitiesResult(searchId)` **Professional** | `GET /news/search-entities/{id}`     |
| `news.resolvedLinks([…])`                              | `POST /news/resolved-links`          |
| `offshoreLeaks.status()`                               | `GET /offshore-leaks/status`         |
| `offshoreLeaks.screenNames([…])`                       | `POST /offshore-leaks/screen-names`  |
| `offshoreLeaks.screenCompany(n)`                       | `GET /offshore-leaks/screen-company` |
| `offshoreLeaks.node(nodeId, opts?)`                    | `GET /offshore-leaks/node/{id}`      |

Sanctions coverage: OFAC (US), UN Security Council, the UK Sanctions List and the EU
Financial Sanctions Files.

</details>

<details>
<summary><b>Registries</b> — <code>client.gleif</code>, <code>client.charity</code>, <code>client.sectorRegistries</code></summary>

| Method                                        | Endpoint                                           |
| --------------------------------------------- | -------------------------------------------------- |
| `gleif.company(n)`                            | `GET /gleif/company`                               |
| `charity.status()`                            | `GET /charity/status`                              |
| `charity.search(q)`                           | `GET /charity/search`                              |
| `charity.get(regno, opts?)`                   | `GET /charity/charity/{regno}`                     |
| `sectorRegistries.variantSearch(registry, n)` | `GET /sector-registries/{registry}/variant-search` |
| `charity.trustees(regno)`                     | `GET /charity/charity/{regno}/trustees`            |

</details>

<details>
<summary><b>Reference data, AI analysis and health</b></summary>

| Method                                                     | Endpoint                                |
| ---------------------------------------------------------- | --------------------------------------- |
| `jurisdictions.list()`                                     | `GET /jurisdictions`                    |
| `jurisdictions.check(country)`                             | `GET /jurisdictions/check`              |
| `offshoreJurisdictions.list()`                             | `GET /offshore-jurisdictions`           |
| `offshoreJurisdictions.check(name)`                        | `GET /offshore-jurisdictions/check`     |
| `analysis.status()`                                        | `GET /analysis/status`                  |
| `analysis.company(n, opts?)` **Professional**              | `POST /analysis/company`                |
| `analysis.adverseMediaOverview(n, opts?)` **Professional** | `POST /analysis/adverse-media-overview` |
| `analysis.filingExtract(n, tx, opts?)`                     | `POST /analysis/filing-extract`         |
| `analysis.chargeRegistration(n, chargeKey, opts?)`         | `POST /analysis/charge-registration`    |
| `client.health()`                                          | `GET /health`                           |
| `client.dataSourceHealth()`                                | `GET /health/data-sources`              |

FATF listings are refreshed after each plenary (roughly February, June and October).

</details>

<details>
<summary><b>Reports</b> — <code>client.reports</code></summary>

| Method                   | Endpoint                    |
| ------------------------ | --------------------------- |
| `reports.data(n, opts?)` | `POST /billing/report-data` |

`reports.data()` returns the full report (the assessment, flags per rule set and every
section's data) as JSON instead of a PDF. It needs an API key and uses one PDF report
credit. `sections` and `ruleSetIds` take an array, sent comma-joined. A report is never
returned with a required check missing: that is a `ServiceUnavailableError` with
`.retryAfter` set (about five minutes) and the credit is returned. The client does not
retry it; wait, then call again.

</details>

Endpoints that proxy an upstream registry return the decoded JSON as `JsonObject`, so
new upstream fields reach you the day they ship instead of waiting on a client release.
The assessment result — the one response shape this API owns — is fully typed.

## Using it in the browser

The client works in the browser, but **do not ship your API key to it**. A key in
front-end code is public, and anyone who reads it can spend your quota. Call the API from
your own server, or put a thin proxy in front of it and point the client at that:

```ts
const client = new KYCCentral({ baseUrl: 'https://your-app.example/api/kyc-proxy' });
```

## Compliance notes

This library is a client for a data API. It is not, and does not provide, regulatory
advice, and using it does not by itself discharge any obligation under the Money
Laundering Regulations.

- **Sanctions and adverse media matching is approximate.** Sanctions lists carry
  transliterated names, aliases and date-of-birth ranges. Every hit is a candidate for
  human review, not a determination.
- **Unconfirmed matches are deliberately low-severity.** Adverse media and Offshore
  Leaks hits start at `*_UNCONFIRMED`. An Offshore Leaks match rises to
  `OFFSHORE_LEAKS_HIT` only when an analyst confirms that specific match;
  adverse-media flags stay low-severity even when confirmed. Don't confirm matches
  programmatically.
- **There is no PEP screening.** The platform ingests sanctions lists only. Nothing here
  identifies politically exposed persons.
- **Check `isPartial()` before recording a clean result.** See
  [Partial results](#partial-results-are-marked-as-partial).
- **Registry data has a lag.** `assessment.dataFetchedAt` tells you how fresh the
  underlying Companies House data is.

## Other languages

| Language                | Package                                                            | Repository                                                         |
| ----------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Python                  | [`kyccentral`](https://pypi.org/project/kyccentral/)               | [kyccentral-python](https://github.com/qualia91/kyccentral-python) |
| JavaScript / TypeScript | [`@kyccentral/sdk`](https://www.npmjs.com/package/@kyccentral/sdk) | [kyccentral-js](https://github.com/qualia91/kyccentral-js)         |
| Elixir / Erlang         | [`kyccentral`](https://hex.pm/packages/kyccentral)                 | [kyccentral-elixir](https://github.com/qualia91/kyccentral-elixir) |

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
git clone https://github.com/qualia91/kyccentral-js
cd kyccentral-js
npm install
npm test
```

The test suite mocks `fetch`, so it runs offline and needs no API key.

## Licence

[MIT](LICENSE) © KYC Central
