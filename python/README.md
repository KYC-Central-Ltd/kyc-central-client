<div align="center">

# KYC Central — Python client

**UK company KYC and AML risk assessment, from one API call.**

[![PyPI](https://img.shields.io/pypi/v/kyccentral.svg)](https://pypi.org/project/kyccentral/)
[![Python versions](https://img.shields.io/pypi/pyversions/kyccentral.svg)](https://pypi.org/project/kyccentral/)
[![CI](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-python.yml/badge.svg)](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-python.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Website](https://kyccentral.co.uk) · [API reference](https://kyccentral.co.uk/api-docs) · [Get an API key](https://kyccentral.co.uk/account) · [Other clients](#other-languages)

</div>

---

Screen a UK company against Companies House, the FCA Register, GLEIF, OFAC / UN / UK / EU
sanctions lists, adverse media and the ICIJ Offshore Leaks
database — then run a configurable rule engine over the result and get back a structured
list of risk flags.

```python
from kyccentral import KYCCentral, RiskLevel

client = KYCCentral()  # reads KYCCENTRAL_API_KEY
assessment = client.kyc.assess("00445790")

print(assessment.company_name, "→", assessment.risk_level.value)
for flag in assessment.flags_at_or_above(RiskLevel.HIGH):
    print(f"  [{flag.severity.value}] {flag.code}: {flag.description}")
```

```
TESCO PLC → medium
  [high] ACCOUNTS_OVERDUE: Annual accounts are 42 days overdue.
```

## Contents

- [Install](#install)
- [Authentication](#authentication)
- [Quick start](#quick-start)
- [Working with an assessment](#working-with-an-assessment)
- [Async](#async)
- [Error handling](#error-handling)
- [Retries and timeouts](#retries-and-timeouts)
- [Rate limits and plans](#rate-limits-and-plans)
- [API coverage](#api-coverage)
- [Compliance notes](#compliance-notes)
- [Contributing](#contributing)

## Install

```bash
pip install kyccentral
```

Requires Python 3.10+. The only dependency is [`httpx`](https://www.python-httpx.org/).

## Authentication

Generate a key in [Account settings](https://kyccentral.co.uk/account), then either set
an environment variable:

```bash
export KYCCENTRAL_API_KEY="your_key"
```

```python
client = KYCCentral()
```

…or pass it explicitly:

```python
client = KYCCentral(api_key="your_key")
```

**A key is not always required.** Reference and lookup endpoints — company search,
company profiles, sanctions and Offshore Leaks `status` / `meta`, FATF jurisdictions,
health — work anonymously at a lower rate limit, which makes the library easy to try
before you sign up. Anonymous `companies.get` and dossier calls return the database copy
only; the fields that were not loaded are named in `_live_fields_not_loaded`.

These **need a key**: assessments (`client.kyc.assess`), the AI endpoints, every
`sanctions` and `offshore_leaks` screening call (`sanctions.screen`, `entities`,
`screen_names`, `screen_company`; `offshore_leaks.screen_names`, `screen_company`, `node`)
and `companies.charge_registrations`. `companies.psc_chain_tree` needs a Professional
subscription.

## Quick start

```python
from kyccentral import KYCCentral, RiskLevel

with KYCCentral() as client:
    # 1. Find the company
    results = client.companies.search("tesco plc", items_per_page=5)
    company_number = results["items"][0]["company_number"]

    # 2. Assess it
    assessment = client.kyc.assess(company_number)

    # 3. Act on the result
    if assessment.critical_flags:
        print("BLOCK — critical findings:")
        for flag in assessment.critical_flags:
            print(" ", flag.code, flag.description)
    elif assessment.risk_level is RiskLevel.LOW and not assessment.is_partial:
        print("Clear to onboard.")
    else:
        print("Refer for manual review.")
```

Using the client as a context manager (or calling `client.close()`) returns its
connection pool. A long-lived client is fine and preferred — construct one per process,
not one per request.

## Working with an assessment

`assess()` returns a typed [`Assessment`](src/kyccentral/models.py):

```python
assessment.company_name  # "TESCO PLC"
assessment.risk_level  # RiskLevel.MEDIUM
assessment.flags  # [RiskFlag(code="ACCOUNTS_OVERDUE", ...), ...]
assessment.rule_results  # every rule, including the ones that passed
assessment.checked_at  # when this assessment ran
assessment.data_fetched_at  # how fresh the underlying registry data is
```

Convenience accessors keep the common checks short:

```python
assessment.is_clear  # no flags were raised (not: every screen ran)
assessment.critical_flags  # blockers
assessment.flags_at_or_above(RiskLevel.HIGH)  # by severity
assessment.has_flag("ACCOUNTS_OVERDUE")  # by code
assessment.flag("PSC_CHAIN_TOO_DEEP")  # -> RiskFlag | None

len(assessment)  # number of flags
for flag in assessment:
    ...  # iterates flags
```

Severities are `RiskLevel.LOW`, `MEDIUM`, `HIGH` and `CRITICAL`, plus `RiskLevel.UNKNOWN` for a
value this client version does not recognise. `UNKNOWN` ranks above `CRITICAL`, so it is never
filtered out by `flags_at_or_above`; the original string is on `flag.raw`.

Each rule result has a `status`: `RuleStatus.PASSED`, `FAILED`, `TO_REVIEW` (the rule
fired, but every flag it raised is an unconfirmed possible match awaiting an analyst, so it
is not counted as a failed check), `NOT_EVALUATED` or `UNKNOWN`. A status this client version
does not recognise, or a missing one, is `UNKNOWN`, never `NOT_EVALUATED`. A `NOT_EVALUATED`
rule carries `not_evaluated_kind`: `pending_extraction` (re-run shortly), `needs_plan`,
`unavailable`, `not_configured`, `not_run` or `None`.

The evidence each rule was judged against is on the `*_summary` attributes —
`officers_summary`, `psc_summary`, `sanctions_summary`, `charges_summary` and so on —
and the untouched response body is always on `assessment.raw`, so a field this client
version doesn't model yet is never lost.

### Partial results are marked as partial

An assessment fans out to a dozen upstream sources. When one is slow or down, the API
returns what it has and says so rather than silently reporting a clean result:

```python
if assessment.is_partial:
    print(
        "Incomplete:",
        assessment.timed_out_services,
        assessment.unavailable_services,
        assessment.failed_rules,
    )
```

**Treat `is_partial` as "not yet screened", not "clean".** An absent flag from a source
that timed out is not evidence of absence.

`is_partial` does not change for two cases that describe what was asked for rather than
what failed, but both still mean an absent flag is not a clean result. Check them too:

- `assessment.scope == "ch_only"` is a Companies House-only run. Sanctions, adverse media,
  FCA, GLEIF and Offshore Leaks were **not run**, and their summaries are
  `{"available": False, "not_run": True}`. Not a clean result for those screens.
- `assessment.people_screening_off` is true when no individual was screened (a
  company-level result). `assessment.people_screening` is
  `{"roles": [...], "declaration_id": ...}`, and a role missing from `roles`
  (`officers_pscs`, `charge_holders`, `overseas_owners`) means those people were shown,
  not screened.

Other typed fields: `assessment.cached` is true when the result came from the cache
(`checked_at` is then the original run's time), and `assessment.lower_risk_factors` lists
non-scoring MLR 2017 reg 37(3) factors as `{code, title, since, text}`. They never change
`risk_level`, and whether simplified due diligence applies is your decision.
`overseas_links_summary`, `psc_chain_listed_top`, `officer_appointment_group_share` and
`data_fetched_at_by_source` are on `assessment.raw`.

### Confirming and dismissing noisy matches

Adverse media and Offshore Leaks matching is fuzzy, so a match starts as a
low-severity `*_UNCONFIRMED` flag. Once an analyst has reviewed a match, pass the
decision back:

```python
assessment = client.kyc.assess(
    "00445790",
    confirmed_leak_ids=["icij-node-12345"],
    dismissed_leak_ids=["icij-node-67890"],
    confirmed_media_urls=["https://news.example/article"],
    dismissed_media_urls=["https://news.example/unrelated"],
)
```

- A confirmed Offshore Leaks match raises `OFFSHORE_LEAKS_HIT` in place of the
  unconfirmed flag.
- A confirmed adverse-media article is recorded and passed to the AI analysis, but
  its flag stays low-severity: adverse media never rises above
  `ADVERSE_MEDIA_UNCONFIRMED`.
- A dismissed article or match drops its flag.

`confirmed_media_urls` and `dismissed_media_urls` take an article key as well as a URL.

The same call takes confirmed identity links (`confirmed_psc_shareholder_links` and
`confirmed_officer_company_links`), overseas-entity decisions
(`confirmed_overseas_entity_links`, `dismissed_overseas_entity_links`,
`listed_overseas_entities`, `not_listed_overseas_entities`) and the company's FCA status.

**The FCA register is no longer checked by default.** It is checked when you pass
`confirmed_fca_frn` or `"fca"` in `sector_registries`; `fca_not_applicable=True` means
do not check it. FCA Register data is for signed-in website sessions only, so API callers
get FCA results through the assessment's `fca_summary`.

```python
assessment = client.kyc.assess(
    "00445790",
    sector_registries=["fca", "gambling"],  # fca, gambling, hmrc_mlr, sra, cqc
    fresh=True,  # skip the result cache
)
```

Only the listed `sector_registries` are checked. Without `fresh`, a cached result comes
back with `cached` true and its original `checked_at`.

### Why individuals are screened

Screening calls take `purpose` and `purpose_text`, which are recorded on the check. The
values are in `kyccentral.PURPOSES`: `cdd_onboarding`, `ongoing_monitoring`,
`counterparty_check`, `sanctions_compliance`, `fraud_prevention` and `other`. `other`
needs `purpose_text` (up to 300 characters). Without a purpose your account's default
applies. A bad value gets a 422 with code `invalid_purpose`; the client does not check it
for you. They are query parameters on `assess`, `sanctions`, `news`, `offshore_leaks` and
the two disqualification methods, and body fields on `analysis.company` and
`reports.data`. Lookups that are about a company accept `company_number` as a query
parameter too, even on POST methods.

### Queued assessments are handled for you

A cold assessment can take longer than a sensible HTTP timeout, so the API may answer
`202 Accepted` with a job id instead of holding the connection open. This client polls
the job and returns the finished assessment either way — you don't have to care:

```python
assessment = client.kyc.assess("00445790")  # blocks until done
assessment = client.kyc.assess("00445790", poll_timeout=300)  # allow longer
job = client.kyc.assess("00445790", wait=False)  # {"job_id": ..., "status": ...}
```

A queued assessment can only be polled with the same key or account that started it; any
other caller gets 404 "Job not found or expired". When the assessment queue is at capacity,
an API-key caller gets 429 with `Retry-After` rather than a 202, which the retry policy below
already covers.

## Async

`AsyncKYCCentral` mirrors the sync client exactly — same namespaces, same method names,
same arguments:

```python
import asyncio
from kyccentral import AsyncKYCCentral


async def main():
    async with AsyncKYCCentral() as client:
        numbers = ["00445790", "02627406", "03824658"]
        assessments = await asyncio.gather(*(client.kyc.assess(n) for n in numbers))
        for a in assessments:
            print(a.company_name, a.risk_level.value, len(a.flags))


asyncio.run(main())
```

## Error handling

Every error inherits from `KYCCentralError`, so one `except` catches transport failures
and API errors alike. Catch the narrower types when you want to react differently:

```python
from kyccentral import (
    KYCCentral,
    KYCCentralError,
    AuthenticationError,
    PermissionDeniedError,
    NotFoundError,
    RateLimitError,
    APIConnectionError,
)

try:
    assessment = client.kyc.assess("00445790")
except NotFoundError:
    print("No such company.")
except PermissionDeniedError as exc:
    print("Plan does not cover this:", exc.detail)  # usually needs Professional
except RateLimitError as exc:
    print("Slow down — retry in", exc.retry_after, "seconds")
except AuthenticationError:
    print("Check KYCCENTRAL_API_KEY.")
except APIConnectionError:
    print("Network problem reaching the API.")
except KYCCentralError as exc:
    print("Unexpected API failure:", exc)
```

| Exception | Status | Usual cause |
|---|---|---|
| `BadRequestError` | 400 | Malformed request |
| `AuthenticationError` | 401 | Missing or invalid API key |
| `PermissionDeniedError` | 403 | Endpoint needs an active Professional subscription, or person screening is switched off |
| `NotFoundError` | 404 | No such company, officer, charge, rule or rule set |
| `UnprocessableEntityError` | 422 | Failed the API's validation — see `.body` |
| `RateLimitError` | 429 | Rate limit or monthly free quota hit — see `.retry_after` |
| `ServerError` / `ServiceUnavailableError` | 5xx | API or an upstream dependency failed |
| `APIConnectionError` / `APITimeoutError` | — | Never reached the API |

### When person screening is switched off

The person-screening routes (`sanctions.screen_names`, `offshore_leaks.screen_names`,
`offshore_leaks.node`, `news.search_names`, `companies.disqualifications` and
`companies.officer_disqualification`) can answer **403** when person screening is switched
off for the account. It surfaces as `PermissionDeniedError`, with the body attached:

```python
try:
    client.sanctions.screen_names(["Alice Example"])
except PermissionDeniedError as exc:
    detail = (exc.body or {}).get("detail")
    if isinstance(detail, dict) and detail.get("code") == "people_screening_off":
        print("People were not screened:", detail.get("reason"), detail.get("role"))
    else:
        raise
```

Company-mode routes do not fail: they report `people_not_screened` (an int, the number of
people left out). `sanctions.screen` and `sanctions.entities` report `people_excluded` and
`people_excluded_reason`. A person who was not screened is not a person who was cleared, so
never record such a result as clean. `sanctions.screen` also answers 422 for a name under
three letters or one made only of generic words.

Charity routes can answer 503 "<Name> lookups are switched off." when the operator disables
the registry.
| `JobFailedError` / `JobTimeoutError` | — | A queued assessment failed or outran `poll_timeout` |

Every `APIStatusError` carries `.status_code`, `.detail`, `.body` and `.headers`.

## Retries and timeouts

GETs retry timeouts, connection failures and retryable statuses (408, 429, 500, 502, 503,
504) twice by default, with exponential backoff plus jitter, honouring `Retry-After`.
POSTs are retried only when the connection was never established, or on 429/503 with a
`Retry-After` header, so a slow AI call is never sent twice. A `Retry-After` longer than
8 seconds is not waited out; the rate-limit error is returned immediately with
`.retry_after` set, so you can schedule the retry yourself. Client errors like 401, 403,
404 and 422 are never retried — they will not become true on a second attempt.

The AI endpoints (`analysis.company`, `analysis.adverse_media_overview`,
`analysis.filing_extract`, `analysis.charge_registration`, `reports.data`) wait up to 120 seconds by default, or the client
timeout if that is longer. Override it per call:

```python
client.analysis.company("00445790", timeout=240.0)  # seconds, this call only
```

```python
client = KYCCentral(
    timeout=60.0,  # per-request, seconds
    max_retries=5,  # 0 disables retries entirely
)
```

Bring your own transport for a shared pool, a proxy, or custom TLS:

```python
import httpx

client = KYCCentral(http_client=httpx.Client(proxy="http://proxy.internal:8080"))
```

The `timeout` argument is ignored when `http_client` is supplied; configure the timeout on
that client. The per-call `timeout` on the AI endpoints still applies.

You keep ownership of a client you supply — this library will not close it. The client
it builds itself never follows redirects, so the API key is never sent to another host; a
3xx surfaces as an `APIStatusError` with the `Location` header. If you supply your own
`httpx` client, make sure it does not follow redirects (the httpx default) or at least does
not forward `X-API-Key` to another origin.

## Rate limits and plans

| Tier | Limit |
|---|---|
| Anonymous | 30 requests / minute, per IP |
| Authenticated | 120 requests / minute |
| Professional subscription | 60 assessments / minute, full endpoint access |
| Free plan | A fixed number of assessments per calendar month |

Cached results and failed runs don't consume free-plan quota. Endpoints marked
**Professional** below raise `PermissionDeniedError` without an active subscription.

Batch endpoints exist precisely to stay inside these limits — `client.sanctions.screen_names([...])`
screens up to 500 names against a single request rather than 500.

## API coverage

Every documented endpoint is available. Each namespace has an identical `Async` twin.

<details>
<summary><b>Companies</b> — <code>client.companies</code></summary>

| Method | Endpoint |
|---|---|
| `search(q, …)` | `GET /companies/search` |
| `search_officers(q, …)` | `GET /companies/search/officers` |
| `advanced_search(…)` | `GET /companies/advanced-search` |
| `get(company_number)` | `GET /companies/{n}` |
| `dossier(n)` | `GET /companies/{n}/dossier` |
| `officers(n)` | `GET /companies/{n}/officers` |
| `officer_company_matches(n)` | `GET /companies/{n}/officer-company-matches` |
| `pscs(n)` | `GET /companies/{n}/persons-with-significant-control` |
| `psc_statements(n)` | `GET /companies/{n}/persons-with-significant-control-statements` |
| `psc_chain_depth(n)` | `GET /companies/{n}/psc-chain-depth` |
| `psc_chain_tree(n, …)` **Professional** | `GET /companies/{n}/psc-chain-tree` |
| `charges(n)` | `GET /companies/{n}/charges` |
| `charge(n, charge_id)` | `GET /companies/{n}/charges/{id}` |
| `charge_filings(n)` | `GET /companies/{n}/charges/filings` |
| `parent_registers(n, …)` **Professional** | `GET /companies/{n}/ownership/parent-registers` |
| `charge_registrations(n)` | `GET /companies/{n}/charges/registrations` |
| `insolvency(n)` | `GET /companies/{n}/insolvency` |
| `disqualifications(n)` | `GET /companies/{n}/disqualifications` |
| `officer_disqualification(n, officer_id)` | `GET /companies/{n}/officers/{id}/disqualification` |
| `officer_appointments(officer_id, …)` | `GET /companies/officers/{id}/appointments` |
| `filing_history(n, …)` **Professional** | `GET /companies/{n}/filing-history` |
| `filing_extract(n, transaction_id)` **Professional** | `GET /companies/{n}/filing-history/{tx}/extract` |
| `statement_of_capital(n)` **Professional** | `GET /companies/{n}/statement-of-capital` |
| `extract_charge_registration(n, charge_key)` **Professional** | `POST /companies/{n}/charges/registration` |

`dossier()` returns profile, officers, PSCs, charges, insolvency and filings in one
request — cheaper than six separate calls.
</details>

<details>
<summary><b>Assessments and rules</b> — <code>client.kyc</code>, <code>client.rule_sets</code>, <code>client.rules</code></summary>

| Method | Endpoint |
|---|---|
| `kyc.assess(company_number \| q, …)` | `GET /kyc/assess` |
| `rule_sets.list()` | `GET /rule-sets` |
| `rules.list()` | `GET /rules` |
| `rules.fields()` | `GET /rules/fields` |
| `jobs.get(job_id)` | `GET /jobs/{id}` |
</details>

<details>
<summary><b>Screening</b> — <code>client.sanctions</code>, <code>client.news</code>, <code>client.offshore_leaks</code></summary>

| Method | Endpoint |
|---|---|
| `sanctions.status()` | `GET /sanctions/status` |
| `sanctions.meta()` | `GET /sanctions/meta` |
| `sanctions.screen(name, …)` | `GET /sanctions/screen` |
| `sanctions.screen_names([…])` | `POST /sanctions/screen-names` |
| `sanctions.screen_company(n, …)` | `GET /sanctions/screen-company` |
| `sanctions.entities(…)` | `GET /sanctions/entities` |
| `news.search_names([…])` **Professional** | `POST /news/search-names` |
| `news.search_entities([…])` **Professional** | `POST /news/search-entities` |
| `news.screen_company(n)` **Professional** | `GET /news/screen-company` |
| `news.screen_entities(n, …)` **Professional** | `GET /news/screen-entities` |
| `news.search_entities_result(search_id)` **Professional** | `GET /news/search-entities/{search_id}` |
| `news.resolved_links([…])` | `POST /news/resolved-links` |
| `offshore_leaks.status()` | `GET /offshore-leaks/status` |
| `offshore_leaks.screen_names([…])` | `POST /offshore-leaks/screen-names` |
| `offshore_leaks.screen_company(n)` | `GET /offshore-leaks/screen-company` |
| `offshore_leaks.node(node_id, …)` | `GET /offshore-leaks/node/{id}` |

Sanctions coverage: OFAC (US), UN Security Council, the UK Sanctions List and the EU
Financial Sanctions Files.
</details>

<details>
<summary><b>Registries</b> — <code>client.gleif</code>, <code>client.charity</code></summary>

| Method | Endpoint |
|---|---|
| `gleif.company(n)` | `GET /gleif/company` |
| `charity.status()` | `GET /charity/status` |
| `charity.search(q)` | `GET /charity/search` |
| `charity.get(regno, …)` | `GET /charity/charity/{regno}` |
| `charity.trustees(regno)` | `GET /charity/charity/{regno}/trustees` |
</details>

<details>
<summary><b>Sector registries</b> — <code>client.sector_registries</code></summary>

| Method | Endpoint |
|---|---|
| `sector_registries.variant_search(registry, n)` | `GET /sector-registries/{registry}/variant-search` |

`registry` is one of `gambling`, `hmrc_mlr`, `sra` or `cqc`; anything else raises
`ValueError` before a request is made. The search reads the database copy under the
company's other names, and a match is a name match to confirm, not a finding.
</details>

<details>
<summary><b>Reference data</b> — <code>client.jurisdictions</code>, <code>client.offshore_jurisdictions</code></summary>

| Method | Endpoint |
|---|---|
| `jurisdictions.list()` | `GET /jurisdictions` |
| `jurisdictions.check(country)` | `GET /jurisdictions/check` |
| `offshore_jurisdictions.list()` | `GET /offshore-jurisdictions` |
| `offshore_jurisdictions.check(name)` | `GET /offshore-jurisdictions/check` |

FATF listings are refreshed after each plenary (roughly February, June and October).
</details>

<details>
<summary><b>AI analysis</b> — <code>client.analysis</code></summary>

| Method | Endpoint |
|---|---|
| `analysis.status()` | `GET /analysis/status` |
| `analysis.company(n, …)` **Professional** | `POST /analysis/company` |
| `analysis.adverse_media_overview(n, …)` **Professional** | `POST /analysis/adverse-media-overview` |
| `analysis.filing_extract(n, tx, …)` | `POST /analysis/filing-extract` |
| `analysis.charge_registration(n, charge_key, …)` | `POST /analysis/charge-registration` |
</details>

<details>
<summary><b>Reports</b> — <code>client.reports</code></summary>

| Method | Endpoint |
|---|---|
| `reports.data(n, …)` | `POST /billing/report-data` |

`reports.data()` returns the full report as JSON instead of a PDF. It requires an API key
and uses one PDF report credit. If a required check is unavailable the API answers 503
with `Retry-After` and returns the credit; the client does not retry it, so wait for
`error.retry_after` and call again.
</details>

<details>
<summary><b>Health</b></summary>

| Method | Endpoint |
|---|---|
| `client.health()` | `GET /health` |
| `client.data_source_health()` | `GET /health/data-sources` |
</details>

Endpoints that proxy an upstream registry return the decoded JSON as a plain `dict`, so
new upstream fields reach you the day they ship instead of waiting on a client release.
The assessment result — the one response shape this API owns — is fully typed.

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
- **Check `is_partial` before recording a clean result.** See
  [Partial results](#partial-results-are-marked-as-partial).
- **Registry data has a lag.** `assessment.data_fetched_at` tells you how fresh the
  underlying Companies House data is.

## Other languages

| Language | Package | Repository |
|---|---|---|
| Python | [`kyccentral`](https://pypi.org/project/kyccentral/) | [kyccentral-python](https://github.com/qualia91/kyccentral-python) |
| JavaScript / TypeScript | [`@kyccentral/sdk`](https://www.npmjs.com/package/@kyccentral/sdk) | [kyccentral-js](https://github.com/qualia91/kyccentral-js) |
| Elixir / Erlang | [`kyccentral`](https://hex.pm/packages/kyccentral) | [kyccentral-elixir](https://github.com/qualia91/kyccentral-elixir) |

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
git clone https://github.com/qualia91/kyccentral-python
cd kyccentral-python
pip install -e ".[dev]"
pytest
```

The test suite mocks every HTTP call, so it runs offline and needs no API key.

## Licence

[MIT](LICENSE) © KYC Central
