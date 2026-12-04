<div align="center">

# KYC Central — Elixir client

**UK company KYC and AML risk assessment, from one API call.**

[![Hex.pm](https://img.shields.io/hexpm/v/kyccentral.svg)](https://hex.pm/packages/kyccentral)
[![Docs](https://img.shields.io/badge/hex-docs-blue.svg)](https://hexdocs.pm/kyccentral)
[![CI](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-elixir.yml/badge.svg)](https://github.com/qualia91/kyc-central-client/actions/workflows/ci-elixir.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Website](https://kyccentral.co.uk) · [API reference](https://kyccentral.co.uk/api-docs) · [Get an API key](https://kyccentral.co.uk/account) · [Other clients](#other-languages)

</div>

---

Screen a UK company against Companies House, the FCA Register, GLEIF, OFAC / UN / UK /
EU sanctions lists, adverse media and the ICIJ Offshore Leaks
database — then run a configurable rule engine over the result and get back a structured
list of risk flags.

```elixir
client = KYCCentral.new()                       # reads KYCCENTRAL_API_KEY
{:ok, assessment} = KYCCentral.KYC.assess(client, "00445790")

IO.puts("#{assessment.company_name} → #{assessment.risk_level}")

for flag <- KYCCentral.Assessment.flags_at_or_above(assessment, :high) do
  IO.puts("  [#{flag.severity}] #{flag.code}: #{flag.description}")
end
```

```
TESCO PLC → medium
  [high] ACCOUNTS_OVERDUE: Annual accounts are 42 days overdue.
```

**One runtime dependency.** The default transport is OTP's own `:httpc`, so adding this
client pulls in [Jason](https://hex.pm/packages/jason) and nothing else — no HTTP stack,
no supervision tree, nothing to start. Prefer Req, Finch or Tesla? [Plug yours in](#using-a-different-http-client).

## Contents

- [Install](#install)
- [Authentication](#authentication)
- [Quick start](#quick-start)
- [Working with an assessment](#working-with-an-assessment)
- [Error handling](#error-handling)
- [Retries, timeouts and TLS](#retries-timeouts-and-tls)
- [Using a different HTTP client](#using-a-different-http-client)
- [Calling from Erlang](#calling-from-erlang)
- [Rate limits and plans](#rate-limits-and-plans)
- [API coverage](#api-coverage)
- [Compliance notes](#compliance-notes)
- [Contributing](#contributing)

## Install

Add `:kyccentral` to your dependencies in `mix.exs`:

```elixir
def deps do
  [
    {:kyccentral, "~> 0.1"}
  ]
end
```

Requires Elixir 1.15+ and OTP 25+.

## Authentication

Generate a key in [Account settings](https://kyccentral.co.uk/account), then either set
an environment variable:

```bash
export KYCCENTRAL_API_KEY="your_key"
```

```elixir
client = KYCCentral.new()
```

…or pass it explicitly:

```elixir
client = KYCCentral.new(api_key: "your_key")
```

**A key is not always required.** Reference and lookup endpoints — company search and
lookups, sanctions and Offshore Leaks `status`/`meta`, FATF jurisdictions, health — work
anonymously at a lower rate limit, which makes the library easy to try before you sign
up. Anonymous `Companies.get/2` and `Companies.dossier/2` calls return the database copy
only; the fields that were not loaded are named in `_live_fields_not_loaded`.

These now need a key: assessments (`KYCCentral.KYC.assess/3`), the AI endpoints,
sanctions `screen/3`, `entities/2` and `screen_names/3`, Offshore Leaks
`screen_names/3`, `screen_company/3` and `node/3`, and
`Companies.charge_registrations/2`. `Companies.psc_chain_tree/3` needs a Professional
subscription.

`KYCCentral.new/1` returns a plain struct. It starts no processes and opens no
connections, so there is nothing to supervise and nothing to close — build one and pass
it around, or memoise it in your application's state.

## Quick start

```elixir
alias KYCCentral.Assessment

client = KYCCentral.new()

with {:ok, %{"items" => [%{"company_number" => number} | _]}} <-
       KYCCentral.Companies.search(client, "tesco plc", items_per_page: 5),
     {:ok, assessment} <- KYCCentral.KYC.assess(client, number) do
  cond do
    Assessment.flags_at(assessment, [:critical]) != [] ->
      {:block, Assessment.flags_at(assessment, [:critical])}

    assessment.risk_level == :low and not Assessment.partial?(assessment) and
      assessment.scope == "full" and not assessment.people_screening_off ->
      :low_risk

    true ->
      :refer
  end
end
```

## Working with an assessment

`assess/3` returns a `%KYCCentral.Assessment{}`:

```elixir
assessment.company_name      # "TESCO PLC"
assessment.risk_level        # :medium
assessment.flags             # [%KYCCentral.RiskFlag{code: "ACCOUNTS_OVERDUE", ...}]
assessment.rule_results      # every rule, including the ones that passed
assessment.checked_at        # when this assessment ran
assessment.data_fetched_at   # how fresh the underlying registry data is
assessment.cached            # true when served from the result cache (checked_at is the original run)
assessment.scope             # "full", or "ch_only" for a Companies House-only run
assessment.people_screening  # %{"roles" => [...], "declaration_id" => ...}
assessment.people_screening_off  # true when no individual was screened
assessment.lower_risk_factors    # non-scoring MLR 2017 reg 37(3) factors
```

**`scope: "ch_only"` and `people_screening_off: true` are not "partial", but they mean
those screens did not run.** In a `ch_only` run, sanctions, adverse media, FCA, GLEIF and
Offshore Leaks were not run (their summaries are `%{"available" => false, "not_run" =>
true}`), and with people screening off no individual was screened, so an absent flag is
not a clean result. A role missing from `people_screening["roles"]` means those people
were shown, not screened. `lower_risk_factors` never change `risk_level`; whether
simplified due diligence applies is your decision.

Severities and statuses are atoms — `:low`, `:medium`, `:high`, `:critical`,
`:unknown` and `:passed`, `:failed`, `:to_review`, `:not_evaluated`, `:unknown` — so
they pattern-match cleanly. `:to_review` means the rule fired, but every flag it raised
is an unconfirmed possible match awaiting an analyst; it is not counted as a failed
check. A rule's `not_evaluated_kind` says why it was not run (`pending_extraction`,
`needs_plan`, `unavailable`, `not_configured`, `not_run`, or `nil`). `:unknown` is a
severity, risk level or rule status this client version does not recognise (an
unrecognised or missing rule status is `:unknown`, not `:not_evaluated`); a severity
ranks above `:critical`, so `flags_at_or_above/2` never filters it out, and the
original string is on `:raw`:

```elixir
case assessment.risk_level do
  level when level in [:critical, :unknown] -> escalate(assessment)
  level when level in [:high, :medium] -> refer(assessment)
  :low -> approve(assessment)
end
```

Helper functions keep the common checks short:

```elixir
alias KYCCentral.Assessment

Assessment.clear?(assessment)                          # no flags raised (not "low risk")
Assessment.critical_flags(assessment)                  # blockers
Assessment.high_flags(assessment)                      # high-severity flags
Assessment.flags_at(assessment, [:critical])           # any severity list
Assessment.flags_at_or_above(assessment, :high)        # by severity
Assessment.has_flag?(assessment, "ACCOUNTS_OVERDUE")   # by code
Assessment.flag(assessment, "PSC_CHAIN_TOO_DEEP")      # -> RiskFlag.t() | nil
Assessment.rules_with_status(assessment, :failed)
```

The evidence each rule was judged against is on the `*_summary` fields —
`:officers_summary`, `:psc_summary`, `:sanctions_summary`, `:charges_summary` and so on
— and the untouched response body is always on `assessment.raw`, so a field this client
version doesn't model yet is never lost.

### Partial results are marked as partial

An assessment fans out to a dozen upstream sources. When one is slow or down, the API
returns what it has and says so rather than silently reporting a clean result:

```elixir
if Assessment.partial?(assessment) do
  Logger.warning("Incomplete assessment",
    timed_out: assessment.timed_out_services,
    unavailable_services: assessment.unavailable_services,
    failed_rules: assessment.failed_rules
  )
end
```

**Treat `partial?/1` as "not yet screened", not "clean".** An absent flag from a source
that timed out is not evidence of absence.

### Choosing what an assessment checks

**FCA is no longer checked by default.** Pass `confirmed_fca_frn:` or list `"fca"` in
`sector_registries:` (`"fca"`, `"gambling"`, `"hmrc_mlr"`, `"sra"`, `"cqc"`). Only the
listed registries are checked. `fca_not_applicable: true` means "do not check FCA".

```elixir
KYCCentral.KYC.assess(client, "00445790", sector_registries: ["fca", "gambling"])
KYCCentral.KYC.assess(client, "00445790", fresh: true)   # bypass the result cache
```

A cached result has `cached: true` and its original `checked_at`.

### Why individuals are being screened

The person-screening calls take `:purpose` (and `:purpose_text`): one of
`KYCCentral.purposes/0`, i.e. `cdd_onboarding`, `ongoing_monitoring`,
`counterparty_check`, `sanctions_compliance`, `fraud_prevention` or `other`. `other`
requires `:purpose_text` (300 characters at most). Without a purpose, the account's
default applies. A bad value gets a 422 with code `invalid_purpose`; it is not
validated client-side.

### Confirming and dismissing noisy matches

Adverse media and Offshore Leaks matching is fuzzy, so a match starts as a
low-severity `*_UNCONFIRMED` flag. Once an analyst has reviewed a match, pass the
decision back:

```elixir
KYCCentral.KYC.assess(client, "00445790",
  confirmed_leak_ids: ["icij-node-12345"],
  dismissed_leak_ids: ["icij-node-67890"],
  confirmed_media_urls: ["https://news.example/article"],
  dismissed_media_urls: ["https://news.example/unrelated"]
)
```

`:confirmed_media_urls` and `:dismissed_media_urls` take an article key as well as a URL.

- A confirmed Offshore Leaks match raises `OFFSHORE_LEAKS_HIT` in place of the
  unconfirmed flag.
- A confirmed adverse-media article is recorded and passed to the AI analysis, but
  its flag stays low-severity: adverse media never rises above
  `ADVERSE_MEDIA_UNCONFIRMED`.
- A dismissed article or match drops its flag.

The same call takes confirmed identity links (`:confirmed_psc_shareholder_links` and
`:confirmed_officer_company_links`) and the company's FCA status (`:confirmed_fca_frn`,
or `fca_not_applicable: true`). FCA Register data is returned in the assessment's
`fca_summary`; the FCA Register endpoints themselves are for signed-in website sessions
only.

### Queued assessments are handled for you

A cold assessment can take longer than a sensible HTTP timeout, so the API may answer
`202 Accepted` with a job id instead of holding the connection open. This client polls
the job and returns the finished assessment either way. A queued assessment can only be
polled with the same key or account that started it; any other caller gets 404 "Job not
found or expired". When the assessment queue is at capacity, an API-key caller gets 429
with `Retry-After` instead of a 202, which the retry policy below already covers.

```elixir
KYCCentral.KYC.assess(client, "00445790")                       # blocks until done
KYCCentral.KYC.assess(client, "00445790", poll_timeout: 300_000) # allow longer
KYCCentral.KYC.assess(client, "00445790", wait: false)           # %{"job_id" => ...}
```

## Error handling

Every function returns `{:ok, result}` or `{:error, %KYCCentral.Error{}}`. Errors carry a
`:kind` atom rather than being split across a tree of exception modules, which makes them
pleasant to match on:

```elixir
case KYCCentral.KYC.assess(client, "00445790") do
  {:ok, assessment} ->
    assessment

  {:error, %KYCCentral.Error{kind: :not_found}} ->
    :no_such_company

  {:error, %KYCCentral.Error{kind: :permission_denied, detail: detail}} ->
    {:upgrade_required, detail}

  {:error, %KYCCentral.Error{kind: :rate_limit, retry_after: seconds}} ->
    {:retry_in, seconds}

  {:error, error} ->
    raise error
end
```

| `:kind` | Status | Usual cause |
|---|---|---|
| `:bad_request` | 400 | Malformed request |
| `:authentication` | 401 | Missing or invalid API key |
| `:permission_denied` | 403 | Endpoint needs an active Professional subscription, or person screening is switched off (`people_screening_off`) |
| `:not_found` | 404 | No such company, officer, charge, rule or rule set |
| `:unprocessable_entity` | 422 | Failed the API's validation — see `:body` |
| `:rate_limit` | 429 | Rate limit or monthly free quota — see `:retry_after` |
| `:server_error` / `:service_unavailable` | 5xx | API or an upstream dependency failed |
| `:connection` / `:timeout` | — | Never reached the API |
| `:job_failed` / `:job_timeout` | — | A queued assessment failed or outran `:poll_timeout` |
| `:invalid_argument` | — | Caught before any request was made |

`KYCCentral.Error` is an exception, so `raise error` works when you would rather not
handle a failure locally.

### Person screening switched off

The person-screening routes (`Sanctions.screen_names/3`, `OffshoreLeaks.screen_names/3`,
`OffshoreLeaks.node/3`, `News.search_names/3`, `Companies.disqualifications/3` and
`Companies.officer_disqualification/4`) can answer **403** when the account has person
screening switched off. It surfaces as `:permission_denied` with the response on `:body`:

```elixir
case KYCCentral.Sanctions.screen_names(client, ["Alice Example"]) do
  {:error, %KYCCentral.Error{kind: :permission_denied, body: %{"detail" => %{"code" => "people_screening_off"} = detail}}} ->
    {:people_screening_off, detail["reason"], detail["role"]}

  other ->
    other
end
```

Company-mode routes (`Sanctions.screen_company/3`, `News.screen_entities/3`) report
`people_not_screened` (an integer) instead. `Sanctions.screen/3` and `entities/2` report
`people_excluded` and `people_excluded_reason`. People who were not screened are not
people who were cleared. `Sanctions.screen/3` answers 422 for a name under 3 letters or
one made only of generic words.

Charity routes can answer 503 "<Name> lookups are switched off." when the operator
disables the registry.

## Retries, timeouts and TLS

GETs retry timeouts, connection failures and retryable statuses (408, 429, 500, 502, 503,
504) twice by default, with exponential backoff plus jitter, honouring `Retry-After`.
A `Retry-After` longer than 8 seconds is not waited out; the rate-limit error is returned
straight away with `:retry_after` set, so the caller can schedule the retry.
POSTs are retried only when the connection was never established, or on 429/503 with
`Retry-After`, so a slow AI call is never sent twice. Client errors like 401, 403, 404 and
422 are never retried — they will not become true on a second attempt.

The AI endpoints (`Analysis.company/3`, `Analysis.adverse_media_overview/3`,
`Analysis.filing_extract/4`, `Analysis.charge_registration/4`,
`Reports.data/3`) default to a 120 s timeout, or the client's
`:receive_timeout` if that is longer. Override it per call:

```elixir
KYCCentral.Analysis.company(client, "00445790", receive_timeout: 180_000)
```

```elixir
KYCCentral.new(
  receive_timeout: 60_000,   # per-request, milliseconds
  max_retries: 5             # 0 disables retries entirely
)
```

The default `:httpc` transport verifies TLS properly — `verify_peer` against the OS trust
store, with hostname checking and TLS 1.2/1.3 only. `:httpc` does **not** do this by
default, and a client that carries an API key must never talk to an unverified peer.

## Using a different HTTP client

Pass `:http` — a one-argument function. This is also how the test suite runs offline:

```elixir
# With Req
http = fn request ->
  case Req.request(
         method: request.method,
         url: request.url,
         headers: request.headers,
         body: request.body,
         receive_timeout: request.receive_timeout,
         retry: false,
         redirect: false,
         decode_body: false
       ) do
    {:ok, resp} -> {:ok, %{status: resp.status, headers: resp.headers, body: resp.body}}
    {:error, reason} -> {:error, reason}
  end
end

client = KYCCentral.new(http: http)
```

The function receives `%{method:, url:, headers:, body:, receive_timeout:}` and must
return `{:ok, %{status:, headers:, body:}}` or `{:error, reason}`. Bodies are decoded
centrally, so returning the raw string is correct — this client's retry policy and error
mapping then apply unchanged.

The default transport never follows redirects, so the API key is never sent to another
host; a 3xx surfaces as an `:unexpected_status` error with the `location` header. If you
supply your own `:http` function, make sure it does not follow redirects, or at least does
not forward `X-API-Key` to another origin.

## Calling from Erlang

Elixir modules are reachable from Erlang with an `Elixir.` prefix:

```erlang
Client = 'Elixir.KYCCentral':new([{api_key, <<"your_key">>}]),
{ok, Assessment} = 'Elixir.KYCCentral.KYC':assess(Client, <<"00445790">>),
RiskLevel = maps:get(risk_level, Assessment),
Flags = maps:get(flags, Assessment).
```

Structs are maps with a `'__struct__'` key, so `maps:get/2` reads any field. Add
`{kyccentral, "0.1.0"}` to your `rebar.config` deps.

## Rate limits and plans

| Tier | Limit |
|---|---|
| Anonymous | 30 requests / minute, per IP |
| Authenticated | 120 requests / minute |
| Professional subscription | 60 assessments / minute, full endpoint access |
| Free plan | A fixed number of assessments per calendar month |

Cached results and failed runs don't consume free-plan quota. Endpoints marked
**Professional** below return `{:error, %KYCCentral.Error{kind: :permission_denied}}`
without an active subscription.

Batch endpoints exist precisely to stay inside these limits —
`KYCCentral.Sanctions.screen_names/3` screens up to 500 names in a single request.

## API coverage

Every documented endpoint is available. Each function takes the client as its first
argument.

<details>
<summary><b>Companies</b> — <code>KYCCentral.Companies</code></summary>

| Function | Endpoint |
|---|---|
| `search/3` | `GET /companies/search` |
| `search_officers/3` | `GET /companies/search/officers` |
| `advanced_search/2` | `GET /companies/advanced-search` |
| `get/2` | `GET /companies/{n}` |
| `dossier/2` | `GET /companies/{n}/dossier` |
| `officers/2` | `GET /companies/{n}/officers` |
| `officer_company_matches/2` | `GET /companies/{n}/officer-company-matches` |
| `pscs/2` | `GET /companies/{n}/persons-with-significant-control` |
| `psc_statements/2` | `GET /companies/{n}/persons-with-significant-control-statements` |
| `psc_chain_depth/2` | `GET /companies/{n}/psc-chain-depth` |
| `psc_chain_tree/3` **Professional** | `GET /companies/{n}/psc-chain-tree` |
| `parent_registers/3` **Professional** | `GET /companies/{n}/ownership/parent-registers` |
| `charges/2` | `GET /companies/{n}/charges` |
| `charge_filings/2` | `GET /companies/{n}/charges/filings` |
| `charge/3` | `GET /companies/{n}/charges/{id}` |
| `charge_registrations/2` | `GET /companies/{n}/charges/registrations` |
| `insolvency/2` | `GET /companies/{n}/insolvency` |
| `disqualifications/3` | `GET /companies/{n}/disqualifications` |
| `officer_disqualification/4` | `GET /companies/{n}/officers/{id}/disqualification` |
| `officer_appointments/3` | `GET /companies/officers/{id}/appointments` |
| `filing_history/3` **Professional** | `GET /companies/{n}/filing-history` |
| `filing_extract/3` **Professional** | `GET /companies/{n}/filing-history/{tx}/extract` |
| `statement_of_capital/2` **Professional** | `GET /companies/{n}/statement-of-capital` |
| `extract_charge_registration/3` **Professional** | `POST /companies/{n}/charges/registration` |

`dossier/2` returns profile, officers, PSCs, charges, insolvency and filings in one
request — cheaper than six separate calls.
</details>

<details>
<summary><b>Assessments and rules</b></summary>

| Function | Endpoint |
|---|---|
| `KYCCentral.KYC.assess/3` | `GET /kyc/assess` |
| `KYCCentral.RuleSets.list/1` | `GET /rule-sets` |
| `KYCCentral.Rules.list/1` | `GET /rules` |
| `KYCCentral.Rules.fields/1` | `GET /rules/fields` |
| `KYCCentral.Jobs.get/2` | `GET /jobs/{id}` |
</details>

<details>
<summary><b>Screening</b></summary>

| Function | Endpoint |
|---|---|
| `KYCCentral.Sanctions.status/1` | `GET /sanctions/status` |
| `KYCCentral.Sanctions.meta/1` | `GET /sanctions/meta` |
| `KYCCentral.Sanctions.screen/3` | `GET /sanctions/screen` |
| `KYCCentral.Sanctions.screen_names/3` | `POST /sanctions/screen-names` |
| `KYCCentral.Sanctions.entities/2` | `GET /sanctions/entities` |
| `KYCCentral.Sanctions.screen_company/3` | `GET /sanctions/screen-company` |
| `KYCCentral.News.search_names/3` **Professional** | `POST /news/search-names` |
| `KYCCentral.News.search_entities/3` **Professional** | `POST /news/search-entities` |
| `KYCCentral.News.screen_company/3` **Professional** | `GET /news/screen-company` |
| `KYCCentral.News.screen_entities/3` **Professional** | `GET /news/screen-entities` |
| `KYCCentral.News.search_entities_result/2` | `GET /news/search-entities/{id}` |
| `KYCCentral.News.resolved_links/2` | `POST /news/resolved-links` |
| `KYCCentral.OffshoreLeaks.status/1` | `GET /offshore-leaks/status` |
| `KYCCentral.OffshoreLeaks.screen_names/3` | `POST /offshore-leaks/screen-names` |
| `KYCCentral.OffshoreLeaks.screen_company/3` | `GET /offshore-leaks/screen-company` |
| `KYCCentral.OffshoreLeaks.node/3` | `GET /offshore-leaks/node/{id}` |

Sanctions coverage: OFAC (US), UN Security Council, the UK Sanctions List and the EU
Financial Sanctions Files.
</details>

<details>
<summary><b>Registries and reference data</b></summary>

| Function | Endpoint |
|---|---|
| `KYCCentral.GLEIF.company/2` | `GET /gleif/company` |
| `KYCCentral.Charity.status/1` | `GET /charity/status` |
| `KYCCentral.Charity.search/2` | `GET /charity/search` |
| `KYCCentral.Charity.get/3` | `GET /charity/charity/{regno}` |
| `KYCCentral.Charity.trustees/2` | `GET /charity/charity/{regno}/trustees` |
| `KYCCentral.SectorRegistries.variant_search/3` | `GET /sector-registries/{registry}/variant-search` |
| `KYCCentral.Jurisdictions.list/1` | `GET /jurisdictions` |
| `KYCCentral.Jurisdictions.check/2` | `GET /jurisdictions/check` |
| `KYCCentral.OffshoreJurisdictions.list/1` | `GET /offshore-jurisdictions` |
| `KYCCentral.OffshoreJurisdictions.check/2` | `GET /offshore-jurisdictions/check` |

FATF listings are refreshed after each plenary (roughly February, June and October).
</details>

<details>
<summary><b>AI analysis and health</b></summary>

| Function | Endpoint |
|---|---|
| `KYCCentral.Analysis.status/1` | `GET /analysis/status` |
| `KYCCentral.Analysis.company/3` **Professional** | `POST /analysis/company` |
| `KYCCentral.Analysis.adverse_media_overview/3` **Professional** | `POST /analysis/adverse-media-overview` |
| `KYCCentral.Analysis.filing_extract/4` | `POST /analysis/filing-extract` |
| `KYCCentral.Analysis.charge_registration/4` | `POST /analysis/charge-registration` |
| `KYCCentral.health/1` | `GET /health` |
| `KYCCentral.data_source_health/1` | `GET /health/data-sources` |
</details>

<details>
<summary><b>Reports</b> — <code>KYCCentral.Reports</code></summary>

| Function | Endpoint |
|---|---|
| `KYCCentral.Reports.data/3` | `POST /billing/report-data` |

The full report as JSON instead of a PDF. Requires an API key and uses one PDF report
credit. A report is never returned with a required check missing: that is a 503 whose
error carries `:retry_after` (about five minutes), and the credit is returned. The client
does not retry it; wait and call again.
</details>

Endpoints that proxy an upstream registry return the decoded JSON as a plain map with
string keys, so new upstream fields reach you the day they ship instead of waiting on a
client release. The assessment result — the one response shape this API owns — is a
typed struct.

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
- **Check `Assessment.partial?/1` before recording a clean result.** See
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
git clone https://github.com/qualia91/kyccentral-elixir
cd kyccentral-elixir
mix deps.get
mix test
```

The test suite injects a stub HTTP function, so it runs offline and needs no API key.

## Licence

[MIT](LICENSE) © KYC Central
