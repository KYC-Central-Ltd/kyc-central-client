/**
 * Shared types.
 *
 * Endpoints that proxy an upstream registry (Companies House, GLEIF, the Charity
 * Commission, …) are typed as {@link JsonObject}: their shape is owned upstream, and
 * pinning it here would silently drop fields the moment upstream adds one. The
 * assessment result is the one response this API owns, so it is fully typed.
 */

/** Any JSON value. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A decoded JSON object, as returned by the registry-proxy endpoints. */
export type JsonObject = Record<string, any>;

/**
 * Severity of a risk flag, and the overall risk level of an assessment.
 *
 * `'unknown'` is a value this client version does not recognise. It ranks above
 * `'critical'` so it is never filtered out; the original string is on `raw`.
 */
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical' | 'unknown';

/**
 * Outcome of a single rule within an assessment.
 *
 * - `to_review`: the rule fired, but every flag it raised is an unconfirmed possible
 *   match awaiting an analyst. Not counted as a failed check.
 * - `unknown`: a status this client version does not recognise, or a missing one. It
 *   fails safe, like severities, instead of reading as `not_evaluated`. The original
 *   string is on `raw`.
 */
export type RuleStatus = 'passed' | 'failed' | 'not_evaluated' | 'to_review' | 'unknown';

/** Ascending severity, for sorting and comparison. */
export const RISK_LEVEL_RANK: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
  unknown: 4,
};

/** A single risk signal raised against a company. */
export interface RiskFlag {
  code: string;
  severity: RiskLevel;
  description: string;
  /** The untouched flag object, so fields this version doesn't model are not lost. */
  raw: JsonObject;
}

/** The per-rule breakdown of an assessment, including rules that passed. */
export interface RuleResult {
  code: string;
  name: string;
  description: string;
  severity: RiskLevel;
  status: RuleStatus;
  /** Why the rule failed, or why it could not be evaluated. */
  reason?: string | null;
  /**
   * Why a `not_evaluated` rule did not run. A plain string, so new values flow
   * through: `pending_extraction` (re-run shortly), `needs_plan`, `unavailable`,
   * `not_configured`, `not_run`, or null.
   */
  notEvaluatedKind: string | null;
  /** The untouched rule result object, so fields this version doesn't model are not lost. */
  raw: JsonObject;
}

/**
 * The result of running a rule set against one company.
 *
 * The `*Summary` fields hold the evidence each rule was evaluated against. Their
 * shapes mirror the corresponding standalone endpoints, so `officersSummary` and
 * `companies.officers()` describe the same data.
 *
 * `overseasLinksSummary`, `pscChainListedTop`, `officerAppointmentGroupShare` and
 * `dataFetchedAtBySource` are not modelled; read them from `raw`.
 */
export interface Assessment {
  // Identity and outcome
  companyNumber: string;
  companyName: string;
  riskLevel: RiskLevel;
  flags: RiskFlag[];
  /** When this assessment ran. */
  checkedAt: string;
  /** How fresh the oldest registry data point in this assessment is. */
  dataFetchedAt: string;
  /** True when served from the result cache; `checkedAt` is then the original run's time. */
  cached: boolean;
  /**
   * `"full"` by default. `"ch_only"` is a Companies House-only run, in which
   * sanctions, adverse media, FCA, GLEIF and Offshore Leaks were **not run** and their
   * summaries are `{ available: false, not_run: true }`. That is not a clean result for
   * those screens. A plain string, so new scopes flow through.
   */
  scope: string;
  /**
   * Which groups of people were screened: `{ roles: [...], declaration_id: string | null }`.
   * Roles are `officers_pscs`, `charge_holders` and `overseas_owners`. A role missing
   * from it means those people were shown, not screened. `{}` when absent.
   */
  peopleScreening: JsonObject;
  /** True when no individual was screened (a company-level result). */
  peopleScreeningOff: boolean;
  /**
   * Non-scoring MLR 2017 reg 37(3) lower-risk factors, each `{ code, title, since, text }`.
   * They never change `riskLevel`, and whether simplified due diligence applies is the
   * user's decision.
   */
  lowerRiskFactors: JsonObject[];

  // Companies House core data
  profile: JsonObject;
  officersSummary: JsonObject;
  pscSummary: JsonObject;
  pscChainDepth: number;
  /**
   * True when the ownership walk hit its depth limit, so `pscChainDepth` is a lower
   * bound (at least N layers).
   */
  pscChainDepthCapped: boolean;
  pscStatementsSummary: JsonObject;
  chargesSummary: JsonObject;
  insolvencySummary: JsonObject;
  filingSummary: JsonObject;
  disqualificationsSummary: JsonObject;
  corporateDisqualificationsSummary: JsonObject;
  officerAppointmentsSummary: JsonObject;
  companyExemptionsSummary: JsonObject;
  confirmationStatementsSummary: JsonObject;
  cs01DocumentSummary: JsonObject;
  statementOfCapitalSummary: JsonObject;

  // Screening and external data
  sanctionsSummary: JsonObject;
  adverseMediaSummary: JsonObject;
  fcaSummary: JsonObject;
  gleifSummary: JsonObject;
  offshoreLeaksSummary: JsonObject;

  // Run metadata
  /** Sources that did not answer in time. */
  timedOutServices: string[];
  /** Sources that were unavailable, so their checks did not run. */
  unavailableServices: string[];
  /** Rules that raised an error rather than returning a verdict. */
  failedRules: string[];
  ruleResults: RuleResult[];
  /** Work deliberately deferred to a background job — poll again later. */
  pendingExtractions: string[];

  /** The untouched response body, so nothing this version doesn't model is lost. */
  raw: JsonObject;
}

/** The envelope returned when the API queues an assessment instead of running it inline. */
export interface QueuedJob {
  job_id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'unknown';
  result?: JsonObject;
  error?: string;
}

const RISK_LEVELS = new Set<string>(['low', 'medium', 'high', 'critical']);
const RULE_STATUSES = new Set<string>(['passed', 'failed', 'not_evaluated', 'to_review']);

/**
 * Map an API severity string onto {@link RiskLevel}. Anything unrecognised (or
 * missing) becomes `'unknown'`, which ranks above `'critical'`, so a value this
 * version does not know can never make a result look lower-risk than it is.
 */
function toRiskLevel(value: unknown): RiskLevel {
  if (typeof value !== 'string') return 'unknown';
  const normalised = value.toLowerCase();
  return RISK_LEVELS.has(normalised) ? (normalised as RiskLevel) : 'unknown';
}

/** Anything unrecognised (or missing) becomes `'unknown'`, so it fails safe. */
function toRuleStatus(value: unknown): RuleStatus {
  if (typeof value !== 'string') return 'unknown';
  const normalised = value.toLowerCase();
  return RULE_STATUSES.has(normalised) ? (normalised as RuleStatus) : 'unknown';
}

function asObject(value: unknown): JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

/** The plain-object entries of a list; `null`, strings, arrays etc. are dropped. */
function objectEntries(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is JsonObject =>
          typeof entry === 'object' && entry !== null && !Array.isArray(entry),
      )
    : [];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

/** Convert a decoded `/v1/kyc/assess` body into a typed {@link Assessment}. */
export function parseAssessment(data: JsonObject): Assessment {
  const flags: RiskFlag[] = objectEntries(data.flags).map((flag): RiskFlag => ({
    code: String(flag.code ?? ''),
    severity: toRiskLevel(flag.severity),
    description: String(flag.description ?? ''),
    raw: flag,
  }));

  const ruleResults: RuleResult[] = objectEntries(data.rule_results).map((rule): RuleResult => ({
    code: String(rule.code ?? ''),
    name: String(rule.name ?? ''),
    description: String(rule.description ?? ''),
    severity: toRiskLevel(rule.severity),
    status: toRuleStatus(rule.status),
    reason: rule.reason ?? null,
    notEvaluatedKind: typeof rule.not_evaluated_kind === 'string' ? rule.not_evaluated_kind : null,
    raw: rule,
  }));

  return {
    companyNumber: String(data.company_number ?? ''),
    companyName: String(data.company_name ?? ''),
    riskLevel: toRiskLevel(data.risk_level),
    flags,
    checkedAt: String(data.checked_at ?? ''),
    dataFetchedAt: String(data.data_fetched_at ?? ''),
    cached: data.cached === true,
    scope: typeof data.scope === 'string' && data.scope ? data.scope : 'full',
    peopleScreening: asObject(data.people_screening),
    peopleScreeningOff: data.people_screening_off === true,
    lowerRiskFactors: objectEntries(data.lower_risk_factors),

    profile: asObject(data.profile),
    officersSummary: asObject(data.officers_summary),
    pscSummary: asObject(data.psc_summary),
    pscChainDepth: Number(data.psc_chain_depth ?? 0),
    pscChainDepthCapped: data.psc_chain_depth_capped === true,
    pscStatementsSummary: asObject(data.psc_statements_summary),
    chargesSummary: asObject(data.charges_summary),
    insolvencySummary: asObject(data.insolvency_summary),
    filingSummary: asObject(data.filing_summary),
    disqualificationsSummary: asObject(data.disqualifications_summary),
    corporateDisqualificationsSummary: asObject(data.corporate_disqualifications_summary),
    officerAppointmentsSummary: asObject(data.officer_appointments_summary),
    companyExemptionsSummary: asObject(data.company_exemptions_summary),
    confirmationStatementsSummary: asObject(data.confirmation_statements_summary),
    cs01DocumentSummary: asObject(data.cs01_document_summary),
    statementOfCapitalSummary: asObject(data.statement_of_capital_summary),

    sanctionsSummary: asObject(data.sanctions_summary),
    adverseMediaSummary: asObject(data.adverse_media_summary),
    fcaSummary: asObject(data.fca_summary),
    gleifSummary: asObject(data.gleif_summary),
    offshoreLeaksSummary: asObject(data.offshore_leaks_summary),

    timedOutServices: asStringArray(data.timed_out_services),
    unavailableServices: asStringArray(data.unavailable_services),
    failedRules: asStringArray(data.failed_rules),
    ruleResults,
    pendingExtractions: asStringArray(data.pending_extractions),

    raw: data,
  };
}

// ── Assessment helpers ───────────────────────────────────────────────────────
// Free functions rather than methods, so an Assessment stays a plain object that
// survives structuredClone, JSON round-trips and React state without surprises.

/**
 * True when no rule in the set raised a flag. That is all it means: it says nothing
 * about screens that did not run (see {@link isPartial}, `scope` and
 * `peopleScreeningOff`), so it is not a clean bill of health.
 */
export function isClear(assessment: Assessment): boolean {
  return assessment.flags.length === 0;
}

/**
 * True when some data was unavailable, so the result is incomplete: a source timed
 * out (`timedOutServices`), was unavailable (`unavailableServices`), a rule failed
 * (`failedRules`), or an extraction is still pending (`pendingExtractions`).
 *
 * A partial assessment is still usable, but an absent flag is not proof of a
 * clean result — treat it as "not yet screened".
 *
 * `scope === 'ch_only'` and `peopleScreeningOff` are not counted as partial because
 * they describe what was asked for, not what failed. They still mean those screens did
 * not run, so an absent flag there is not evidence of a clean result. Check them
 * before relying on the result.
 */
export function isPartial(assessment: Assessment): boolean {
  return (
    assessment.timedOutServices.length > 0 ||
    assessment.unavailableServices.length > 0 ||
    assessment.failedRules.length > 0 ||
    assessment.pendingExtractions.length > 0
  );
}

/**
 * Flags at `level` or more severe.
 *
 * A flag whose severity is `'unknown'` (a value this client version does not
 * recognise) ranks above `'critical'`, so it is never filtered out. The original
 * string is on `flag.raw`.
 */
export function flagsAtOrAbove(assessment: Assessment, level: RiskLevel): RiskFlag[] {
  const threshold = RISK_LEVEL_RANK[level];
  return assessment.flags.filter((flag) => RISK_LEVEL_RANK[flag.severity] >= threshold);
}

/** Flags matching any of `levels`. */
export function flagsAt(assessment: Assessment, ...levels: RiskLevel[]): RiskFlag[] {
  const wanted = new Set(levels);
  return assessment.flags.filter((flag) => wanted.has(flag.severity));
}

/**
 * Flags at `'critical'` severity: the ones that should block onboarding. A flag of
 * `'unknown'` severity is not included here; use `flagsAtOrAbove(assessment, 'critical')`
 * to catch those too.
 */
export function criticalFlags(assessment: Assessment): RiskFlag[] {
  return flagsAt(assessment, 'critical');
}

/** Flags at `'high'` severity. */
export function highFlags(assessment: Assessment): RiskFlag[] {
  return flagsAt(assessment, 'high');
}

/** True when a flag with `code` was raised, e.g. `"ACCOUNTS_OVERDUE"`. */
export function hasFlag(assessment: Assessment, code: string): boolean {
  return assessment.flags.some((flag) => flag.code === code);
}

/** The flag with `code`, or `undefined` when it was not raised. */
export function findFlag(assessment: Assessment, code: string): RiskFlag | undefined {
  return assessment.flags.find((flag) => flag.code === code);
}
