/**
 * The risk assessment endpoint — the reason this API exists.
 *
 * **Queued assessments.** A cold assessment fans out to a dozen upstream sources
 * and can take longer than a sensible HTTP timeout, so the API may accept the
 * request with `202 Accepted` and a job id instead of holding the connection
 * open. This client hides that: it polls the job to completion and resolves with
 * the finished {@link Assessment} either way. Pass `wait: false` to receive the
 * raw envelope and drive polling yourself.
 */

import { JobFailedError, JobTimeoutError } from '../errors.js';
import { seg, type Transport } from '../transport.js';
import { parseAssessment, type Assessment, type JsonObject, type QueuedJob } from '../types.js';
import type { CallOptions } from './companies.js';
import type { PurposeOptions } from './screening.js';

export const DEFAULT_POLL_INTERVAL_MS = 2_000;
export const DEFAULT_POLL_TIMEOUT_MS = 180_000;

const QUEUED_STATUSES = new Set(['queued', 'running']);

export interface AssessOptions extends PurposeOptions {
  /** Company name to search — the top result is assessed. Alternative to a number. */
  q?: string;
  /** Rule set slug. Defaults to the API's `"default"` set. */
  ruleSetId?: string;
  /** Run one rule instead of a whole set, e.g. `"ACCOUNTS_OVERDUE"`. Overrides `ruleSetId`. */
  ruleCode?: string;
  /**
   * Adverse-media article keys (an `article_key`, or a legacy article URL) an analyst
   * has reviewed and confirmed as genuine. Recorded and passed to the AI analysis. Does not change severity: adverse-media
   * flags always stay at low-severity `ADVERSE_MEDIA_UNCONFIRMED`.
   */
  confirmedMediaUrls?: string[];
  /**
   * Adverse-media article keys (an `article_key`, or a legacy article URL) an analyst
   * has confirmed as not relevant. Drops
   * `ADVERSE_MEDIA_UNCONFIRMED` for those articles.
   */
  dismissedMediaUrls?: string[];
  /**
   * ICIJ Offshore Leaks match ids an analyst has confirmed as genuine. Raises
   * `OFFSHORE_LEAKS_HIT` for those matches in place of the low-severity
   * `OFFSHORE_LEAKS_UNCONFIRMED`.
   */
  confirmedLeakIds?: string[];
  /**
   * ICIJ Offshore Leaks match ids an analyst has confirmed as not relevant. Drops the
   * Offshore Leaks flag for those matches.
   */
  dismissedLeakIds?: string[];
  /** Confirmed PSC/shareholder identity links, each `"<psc name>||<shareholder name>"`. */
  confirmedPscShareholderLinks?: string[];
  /**
   * Analyst-confirmed links between a corporate officer and the registered company it
   * is, each formatted `"<officer name>||<company number>"`.
   * `companies.officerCompanyMatches` suggests candidates.
   */
  confirmedOfficerCompanyLinks?: string[];
  /** An analyst-confirmed FCA firm reference number (FRN) for this company. At most 10 characters. */
  confirmedFcaFrn?: string;
  /**
   * Do not check the FCA register. Ignored when `sectorRegistries` includes `"fca"`.
   * Wins over `confirmedFcaFrn` when both are set.
   */
  fcaNotApplicable?: boolean;
  /**
   * Skip the result cache and run the assessment again. Rate limits apply as usual,
   * and on the free plan it uses one of the month's assessments once it completes.
   * Without it, a cached result is returned with `cached` true and its original
   * `checkedAt`. Sent only when true.
   */
  fresh?: boolean;
  /**
   * Sector registries to check, from `fca`, `gambling`, `hmrc_mlr`, `sra`, `cqc`
   * (passed through, not validated). Only listed registries are checked. Without
   * any, the FCA register is checked only when `confirmedFcaFrn` is given: FCA is no
   * longer checked by default.
   */
  sectorRegistries?: string[];
  /**
   * Linked overseas entities (OE numbers) the caller has marked as listed. Overrides
   * the GLEIF check: suppresses `OE_NO_BENEFICIAL_OWNER_IDENTIFIED` and lets a PSC
   * chain ending there count as a listed group.
   */
  listedOverseasEntities?: string[];
  /** Linked overseas entities (OE numbers) marked as NOT listed, overriding the GLEIF check. */
  notListedOverseasEntities?: string[];
  /**
   * Analyst-confirmed links between an overseas corporate party (PSC, officer,
   * shareholder or charge holder) and its Register of Overseas Entities registration,
   * each `"<party name>||<OE number>"`.
   */
  confirmedOverseasEntityLinks?: string[];
  /**
   * Overseas-entity candidates the caller has rejected for a party, each
   * `"<party name>||<OE number>"`. A dismissed candidate is never linked automatically.
   */
  dismissedOverseasEntityLinks?: string[];
  /** Poll a queued assessment to completion. Default `true`. */
  wait?: boolean;
  /** Milliseconds between polls of a queued job. */
  pollIntervalMs?: number;
  /** Give up waiting after this many milliseconds. */
  pollTimeoutMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when the API returned a job envelope rather than an assessment. */
function isQueued(payload: unknown): payload is QueuedJob {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'job_id' in payload &&
    !('company_number' in payload)
  );
}

/**
 * Return the finished result, or `undefined` while the job is still running.
 *
 * @throws {JobFailedError} when the API reports the job as failed.
 */
function jobOutcome(state: QueuedJob): JsonObject | undefined {
  if (QUEUED_STATUSES.has(state.status)) return undefined;

  if (state.status === 'error') {
    throw new JobFailedError(state.error ?? 'The assessment job failed.', state.job_id);
  }
  if (state.status === 'done') {
    if (state.result && typeof state.result === 'object') return state.result;
    throw new JobFailedError(
      'The assessment finished but its result was no longer available — please re-run.',
      state.job_id,
    );
  }
  throw new JobFailedError(`Unexpected job status ${String(state.status)}.`, state.job_id);
}

/** Poll background jobs. You rarely need this — `kyc.assess()` polls for you. */
export class Jobs {
  constructor(private readonly transport: Transport) {}

  /**
   * Current state of a job.
   *
   * `status` is one of `queued`, `running`, `done` or `error`.
   *
   * A queued assessment can only be polled with the same key or account that started it;
   * any other caller gets 404 "Job not found or expired". When the assessment queue is
   * at capacity, an API-key caller gets 429 with `Retry-After`, not a 202; the retry
   * policy covers this.
   */
  async get(jobId: string, options: CallOptions = {}): Promise<QueuedJob> {
    return this.transport.get(`/jobs/${seg(jobId, 'jobId')}`, options);
  }
}

/**
 * Run risk assessments. **Requires an API key** on every plan.
 *
 * Free-plan keys are capped at a fixed number of assessments per calendar month;
 * exceeding it throws {@link RateLimitError}. Cached results and failed runs do
 * not consume quota.
 */
export class Kyc {
  constructor(private readonly transport: Transport) {}

  /**
   * Assess one company against a rule set.
   *
   * Pass a company number, or `{ q }` to assess the top result for a name — but
   * prefer the number, so you always know which entity you screened.
   *
   * @throws {TypeError} Neither or both of `companyNumber` and `q` given, or a
   *   non-positive `pollIntervalMs` / `pollTimeoutMs`.
   * @throws {AuthenticationError} No API key configured.
   * @throws {NotFoundError} No such company, rule set or rule.
   * @throws {RateLimitError} Rate limit or monthly free quota hit.
   * @throws {JobTimeoutError} A queued assessment outran `pollTimeoutMs`.
   */
  async assess(companyNumber: string, options?: AssessOptions): Promise<Assessment>;
  async assess(options: AssessOptions & { q: string }): Promise<Assessment>;
  async assess(
    companyNumberOrOptions: string | (AssessOptions & { q: string }),
    maybeOptions: AssessOptions = {},
  ): Promise<Assessment | QueuedJob> {
    const isNumberForm = typeof companyNumberOrOptions === 'string';
    const options: AssessOptions = isNumberForm ? maybeOptions : companyNumberOrOptions;
    const companyNumber = isNumberForm ? companyNumberOrOptions : undefined;

    // Reject up front: a non-positive interval would poll the jobs endpoint in a hot loop.
    if (options.pollIntervalMs !== undefined && !(options.pollIntervalMs > 0)) {
      throw new TypeError('pollIntervalMs must be > 0');
    }
    if (options.pollTimeoutMs !== undefined && !(options.pollTimeoutMs > 0)) {
      throw new TypeError('pollTimeoutMs must be > 0');
    }

    if (!companyNumber && !options.q) {
      throw new TypeError('Provide either a company number or `q`.');
    }
    if (companyNumber && options.q) {
      throw new TypeError('Provide either a company number or `q`, not both.');
    }

    const payload = await this.transport.get<JsonObject | QueuedJob>('/kyc/assess', {
      params: {
        company_number: companyNumber,
        q: options.q,
        rule_set_id: options.ruleSetId,
        rule_code: options.ruleCode,
        confirmed_media_url: options.confirmedMediaUrls,
        dismissed_media_url: options.dismissedMediaUrls,
        confirmed_leak_id: options.confirmedLeakIds,
        dismissed_leak_id: options.dismissedLeakIds,
        confirmed_psc_shareholder_link: options.confirmedPscShareholderLinks,
        confirmed_officer_company_link: options.confirmedOfficerCompanyLinks,
        confirmed_fca_frn: options.confirmedFcaFrn,
        fca_not_applicable: options.fcaNotApplicable ? true : undefined,
        fresh: options.fresh ? true : undefined,
        sector_registry: options.sectorRegistries,
        listed_overseas_entity: options.listedOverseasEntities,
        not_listed_overseas_entity: options.notListedOverseasEntities,
        confirmed_overseas_entity_link: options.confirmedOverseasEntityLinks,
        dismissed_overseas_entity_link: options.dismissedOverseasEntityLinks,
        purpose: options.purpose,
        purpose_text: options.purposeText,
      },
      signal: options.signal,
    });

    if (!isQueued(payload)) return parseAssessment(payload as JsonObject);
    if (options.wait === false) return payload;

    return parseAssessment(await this.awaitJob(payload.job_id, options));
  }

  private async awaitJob(jobId: string, options: AssessOptions): Promise<JsonObject> {
    const intervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const timeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;

    for (;;) {
      const state = await this.transport.get<QueuedJob>(`/jobs/${seg(jobId, 'jobId')}`, {
        signal: options.signal,
      });

      const result = jobOutcome(state);
      if (result !== undefined) return result;

      if (Date.now() + intervalMs > deadline) {
        throw new JobTimeoutError(
          `Assessment job ${jobId} did not finish within ${timeoutMs}ms. It may still ` +
            'complete — re-running the same request will return the cached result once it does.',
          jobId,
        );
      }
      await sleep(intervalMs);
    }
  }
}

/** Discover the rule sets available to your key. */
export class RuleSets {
  constructor(private readonly transport: Transport) {}

  /** Every rule set you can run: built-ins plus your workspace sets. */
  async list(options: CallOptions = {}): Promise<JsonObject[]> {
    return this.transport.get('/rule-sets', options);
  }
}

/** Discover individual rules and the company fields they can test. */
export class Rules {
  constructor(private readonly transport: Transport) {}

  /** Every rule, with its code, severity and rationale. */
  async list(options: CallOptions = {}): Promise<JsonObject[]> {
    return this.transport.get('/rules', options);
  }

  /** Company data fields exposed to configurable rule conditions. */
  async fields(options: CallOptions = {}): Promise<unknown> {
    return this.transport.get('/rules/fields', options);
  }
}
