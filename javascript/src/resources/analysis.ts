/** AI analysis endpoints. */

import { AI_TIMEOUT_MS, trimChargeKey, type Transport } from '../transport.js';
import type { JsonObject } from '../types.js';
import type { CallOptions } from './companies.js';
import type { Purpose } from './screening.js';

/** Options shared by the AI endpoints. */
export interface AICallOptions extends CallOptions {
  /**
   * Timeout for this call in milliseconds. Defaults to 120 000, or the client's
   * `timeoutMs` if that is longer.
   */
  timeoutMs?: number;
}

const FILING_EXTRACT_MODES = ['extract', 'verify'] as const;
export type FilingExtractMode = (typeof FILING_EXTRACT_MODES)[number];

export interface AnalyseCompanyOptions extends AICallOptions {
  /** Rule set whose findings should frame the analysis. */
  ruleSetId?: string;
  /** Override the AI provider, e.g. `"claude"`, `"gpt"`, `"gemini"`. */
  provider?: string;
  /** Why individuals are being screened. See `PURPOSES`. Sent in the body only when set. */
  purpose?: Purpose;
  /** Required when `purpose` is `other`. At most 300 characters. */
  purposeText?: string;
  /** Restrict the write-up to named sections. At most 50. */
  sections?: string[];
  /**
   * Evidence gathered elsewhere — confirmed screening hits, selected filings,
   * analyst-confirmed identity links — folded into the prompt so the analysis
   * reflects your review rather than raw unconfirmed matches. Adverse-media
   * confirmations go under `adverse_media_review` (the old `adverse_media` key is
   * silently ignored). There is no FCA key: FCA Register data is for signed-in
   * website sessions only; use `kyc.assess({ confirmedFcaFrn })` and read `fcaSummary`.
   */
  context?: JsonObject;
}

export interface ChargeRegistrationOptions extends AICallOptions {
  /** Override the AI provider. */
  provider?: string;
}

export interface AdverseMediaOverviewOptions extends AICallOptions {
  provider?: string;
  /** Search results to summarise, as returned by `news.screenCompany()`. */
  results?: JsonObject;
}

export interface FilingExtractOptions extends AICallOptions {
  /** `"extract"` pulls structured data out; `"verify"` checks an existing extraction. */
  mode?: FilingExtractMode;
  provider?: string;
}

/** `signal` plus the effective timeout: the per-call value, else max(client, 120 s). */
export function aiRequest(
  transport: Transport,
  options: AICallOptions,
): { signal?: AbortSignal; timeoutMs: number } {
  if (options.timeoutMs !== undefined && !(options.timeoutMs > 0)) {
    throw new TypeError('timeoutMs must be greater than 0');
  }
  return {
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? Math.max(transport.timeoutMs, AI_TIMEOUT_MS),
  };
}

/**
 * LLM-written analyst commentary over an assessment.
 *
 * **Requires an active Professional subscription**, except for {@link status}.
 * These calls invoke a language model, so they are slower and dearer than the
 * deterministic rule engine — and, like any LLM output, the narrative is a
 * drafting aid for an analyst, not a compliance decision.
 */
export class Analysis {
  constructor(private readonly transport: Transport) {}

  /** Which AI providers are configured. Available without a subscription. */
  async status(options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/analysis/status', options);
  }

  /** Write a narrative risk analysis for one company. */
  async company(companyNumber: string, options: AnalyseCompanyOptions = {}): Promise<JsonObject> {
    const body: JsonObject = { company_number: companyNumber };
    if (options.ruleSetId !== undefined) body.rule_set_id = options.ruleSetId;
    if (options.provider !== undefined) body.provider = options.provider;
    if (options.sections?.length) {
      if (options.sections.length > 50) {
        throw new TypeError(`sections accepts at most 50 entries, got ${options.sections.length}`);
      }
      body.sections = options.sections;
    }
    if (options.context !== undefined) body.context = options.context;
    if (options.purpose !== undefined) body.purpose = options.purpose;
    if (options.purposeText !== undefined) body.purpose_text = options.purposeText;

    return this.transport.post('/analysis/company', {
      body,
      ...aiRequest(this.transport, options),
    });
  }

  /** Summarise adverse media results into a short overview. */
  async adverseMediaOverview(
    companyNumber: string,
    options: AdverseMediaOverviewOptions = {},
  ): Promise<JsonObject> {
    const body: JsonObject = { company_number: companyNumber };
    if (options.provider !== undefined) body.provider = options.provider;
    if (options.results !== undefined) body.results = options.results;

    return this.transport.post('/analysis/adverse-media-overview', {
      body,
      ...aiRequest(this.transport, options),
    });
  }

  /** Read a filing PDF with an LLM. */
  async filingExtract(
    companyNumber: string,
    transactionId: string,
    options: FilingExtractOptions = {},
  ): Promise<JsonObject> {
    const mode = options.mode ?? 'extract';
    if (!FILING_EXTRACT_MODES.includes(mode)) {
      throw new TypeError(
        `mode must be one of ${FILING_EXTRACT_MODES.join(', ')}, got '${String(mode)}'`,
      );
    }

    const body: JsonObject = {
      company_number: companyNumber,
      transaction_id: transactionId,
      mode,
    };
    if (options.provider !== undefined) body.provider = options.provider;

    return this.transport.post('/analysis/filing-extract', {
      body,
      ...aiRequest(this.transport, options),
    });
  }

  /**
   * Read a charge's "Registration of a charge" form with a vision-capable LLM, for
   * forms with no text layer (paper and pre-2013 filings) — the case
   * `companies.extractChargeRegistration` answers with `needs_ai`. Returns the same
   * merged record, with source `"ai_vision"`; an unreadable form returns
   * `{"available": false, "reason": ...}`. Spends AI credits on first use; a repeat
   * call for the same charge is served from the stored record.
   *
   * @throws {TypeError} `chargeKey` is blank.
   */
  async chargeRegistration(
    companyNumber: string,
    chargeKey: string,
    options: ChargeRegistrationOptions = {},
  ): Promise<JsonObject> {
    const body: JsonObject = {
      company_number: companyNumber,
      charge_key: trimChargeKey(chargeKey),
    };
    if (options.provider !== undefined) body.provider = options.provider;

    return this.transport.post('/analysis/charge-registration', {
      body,
      ...aiRequest(this.transport, options),
    });
  }
}
