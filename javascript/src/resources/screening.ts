/** Screening sources: sanctions, adverse media, offshore leaks, GLEIF. */

import { namesBody, seg, type Transport } from '../transport.js';
import type { JsonObject } from '../types.js';
import type { CallOptions } from './companies.js';

/** Declared in the API schema for the batch sanctions and offshore-leaks endpoints. */
export const MAX_SCREEN_NAMES = 500;

/** Declared in the API schema for `news.resolvedLinks`. */
export const MAX_RESOLVED_LINKS = 200;

/**
 * Values accepted for `purpose`: why the lookup is being run. `other` requires
 * `purposeText` (at most 300 characters). Without a purpose, the account's default
 * applies. A bad value gets a 422 with code `invalid_purpose`; the client does not
 * validate it.
 */
export const PURPOSES = [
  'cdd_onboarding',
  'ongoing_monitoring',
  'counterparty_check',
  'sanctions_compliance',
  'fraud_prevention',
  'other',
] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface PurposeOptions extends CallOptions {
  /** Why the lookup is being run; see {@link PURPOSES}. */
  purpose?: Purpose;
  /** Required when `purpose` is `other`. At most 300 characters. */
  purposeText?: string;
}

/** Options for company-mode screening calls. */
export type ScreenCompanyOptions = PurposeOptions;

export interface ScreenEntitiesOptions extends PurposeOptions {
  /** Overseas-entity links an analyst has confirmed. Sent as repeated `confirmed_overseas_entity_link`. */
  confirmedOverseasEntityLinks?: string[];
  /** Overseas-entity links an analyst has dismissed. Sent as repeated `dismissed_overseas_entity_link`. */
  dismissedOverseasEntityLinks?: string[];
}

export interface ScreenOptions extends CallOptions {
  /**
   * Fuzzy-match threshold, an integer from 1 to 100. Overrides the server default;
   * lower values return more, weaker candidates.
   */
  threshold?: number;
  /** Vector-similarity threshold, from 0.0 to 1.0. Overrides the server default. */
  vectorThreshold?: number;
}

export interface EntitiesOptions extends CallOptions {
  /** Substring filter on entity name. */
  search?: string;
  /** e.g. `"person"` or `"organization"`. */
  entityType?: string;
  /** Filter to currently-designated entities. */
  sanctioned?: boolean;
  /** Restrict to one source list, e.g. `"gb_fcdo_sanctions"`. */
  dataset?: string;
  page?: number;
  pageSize?: number;
}

/** An entity with several known names, for {@link News.searchEntities}. */
export interface SearchEntity {
  /** Yours to choose. Echoed back on results, so use it to join onto your records. */
  key: string;
  names: string[];
}

export interface NodeOptions extends CallOptions {
  /** Expected name, used to disambiguate when the id is ambiguous. */
  name?: string;
  /** Expected node type, used the same way. */
  nodeType?: string;
}

function normaliseEntities(entities: readonly SearchEntity[]): { entities: SearchEntity[] } {
  const payload = entities.map((entity) => {
    const key = String(entity?.key ?? '').trim();
    const names = (entity?.names ?? []).map((name) => String(name).trim()).filter(Boolean);
    if (!key) throw new TypeError("each entity needs a non-empty 'key'");
    if (names.length === 0) throw new TypeError(`entity '${key}' needs at least one name`);
    return { key, names };
  });
  if (payload.length === 0) throw new TypeError('entities must contain at least one entry');
  return { entities: payload };
}

/**
 * Screen names against OFAC, the UN Security Council, the UK Sanctions List and
 * the EU Financial Sanctions Files.
 *
 * Matching is approximate — these lists carry transliterated names, aliases and
 * date-of-birth ranges — so treat every hit as a candidate for human review
 * rather than a confirmed match.
 */
export class Sanctions {
  constructor(private readonly transport: Transport) {}

  /** Whether the screening dataset is loaded and ready. */
  async status(options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/sanctions/status', options);
  }

  /** Provenance of the loaded lists: sources, publication dates, record counts. */
  async meta(options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/sanctions/meta', options);
  }

  /** Screen a single name. */
  async screen(name: string, options: ScreenOptions = {}): Promise<JsonObject> {
    return this.transport.get('/sanctions/screen', {
      params: { name, threshold: options.threshold, vector_threshold: options.vectorThreshold },
      signal: options.signal,
    });
  }

  /**
   * Screen up to 500 names in one request.
   *
   * Far cheaper than a loop over {@link screen}: one request against your rate
   * limit instead of one per name.
   */
  async screenNames(names: readonly string[], options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.post('/sanctions/screen-names', {
      body: namesBody(names, MAX_SCREEN_NAMES),
      signal: options.signal,
    });
  }

  /**
   * Screen a company and its officers and PSCs against the sanctions lists.
   * **Requires an API key.** Matching is approximate: every hit is a candidate for
   * review. The response has `people_not_screened` (int), the number of people who
   * were shown but not screened, so a result with a non-zero count is not a clean
   * result for those people.
   */
  async screenCompany(
    companyNumber: string,
    options: ScreenCompanyOptions = {},
  ): Promise<JsonObject> {
    return this.transport.get('/sanctions/screen-company', {
      params: {
        company_number: seg(companyNumber, 'companyNumber'),
        purpose: options.purpose,
        purpose_text: options.purposeText,
      },
      signal: options.signal,
    });
  }

  /** Browse the underlying sanctions entities. */
  async entities(options: EntitiesOptions = {}): Promise<JsonObject> {
    return this.transport.get('/sanctions/entities', {
      params: {
        search: options.search,
        entity_type: options.entityType,
        sanctioned: options.sanctioned,
        dataset: options.dataset,
        page: options.page,
        page_size: options.pageSize,
      },
      signal: options.signal,
    });
  }
}

/**
 * Adverse media search. **Requires an active Professional subscription.**
 *
 * Name matching against news results is noisy by nature, so a hit here is a lead
 * to review, not a finding. In an assessment these only raise a low-severity
 * `ADVERSE_MEDIA_UNCONFIRMED` flag until an analyst confirms the article.
 */
export class News {
  constructor(private readonly transport: Transport) {}

  /**
   * Search adverse media for a batch of names.
   *
   * The per-request cap is set server-side and can be tuned by the operator, so
   * a large batch may be rejected with a 422.
   */
  async searchNames(names: readonly string[], options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.post('/news/search-names', {
      body: namesBody(names),
      signal: options.signal,
    });
  }

  /** Search adverse media for entities that each have several known names. */
  async searchEntities(
    entities: readonly SearchEntity[],
    options: CallOptions = {},
  ): Promise<JsonObject> {
    return this.transport.post('/news/search-entities', {
      body: normaliseEntities(entities),
      signal: options.signal,
    });
  }

  /**
   * The entities (company, officers, PSCs, with source tags) that {@link searchEntities}
   * takes, built from a company number. **Requires an active Professional subscription.**
   */
  async screenEntities(
    companyNumber: string,
    options: ScreenEntitiesOptions = {},
  ): Promise<JsonObject> {
    return this.transport.get('/news/screen-entities', {
      params: {
        company_number: seg(companyNumber, 'companyNumber'),
        confirmed_overseas_entity_link: options.confirmedOverseasEntityLinks,
        dismissed_overseas_entity_link: options.dismissedOverseasEntityLinks,
        purpose: options.purpose,
        purpose_text: options.purposeText,
      },
      signal: options.signal,
    });
  }

  /** Poll a pending {@link searchEntities} call by its `search_id`. */
  async searchEntitiesResult(searchId: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get(`/news/search-entities/${seg(searchId, 'searchId')}`, options);
  }

  /**
   * Resolve publisher links from cache only, for up to 200 URLs. Any signed-in key.
   *
   * @throws {TypeError} `urls` is empty or has more than 200 entries.
   */
  async resolvedLinks(urls: readonly string[], options: CallOptions = {}): Promise<JsonObject> {
    if (urls.length === 0) throw new TypeError('urls must contain at least one entry');
    if (urls.length > MAX_RESOLVED_LINKS) {
      throw new TypeError(`urls accepts at most ${MAX_RESOLVED_LINKS} entries, got ${urls.length}`);
    }
    return this.transport.post('/news/resolved-links', {
      body: { urls: [...urls] },
      signal: options.signal,
    });
  }

  /** Search adverse media for a company and its officers and PSCs. */
  async screenCompany(companyNumber: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/news/screen-company', {
      params: { company_number: seg(companyNumber, 'companyNumber') },
      signal: options.signal,
    });
  }
}

/**
 * Screen against the ICIJ Offshore Leaks database.
 *
 * Covers the Panama, Paradise and Pandora Papers plus the Offshore Leaks and
 * Bahamas Leaks datasets. As with adverse media, matches are name-based and
 * unconfirmed hits only raise a low-severity flag in an assessment.
 */
export class OffshoreLeaks {
  constructor(private readonly transport: Transport) {}

  /** Whether the Offshore Leaks dataset is available. */
  async status(options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/offshore-leaks/status', options);
  }

  /** Screen up to 500 names against the leaks datasets. */
  async screenNames(names: readonly string[], options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.post('/offshore-leaks/screen-names', {
      body: namesBody(names, MAX_SCREEN_NAMES),
      signal: options.signal,
    });
  }

  /** Screen a company and its officers and PSCs against the leaks datasets. */
  async screenCompany(companyNumber: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/offshore-leaks/screen-company', {
      params: { company_number: seg(companyNumber, 'companyNumber') },
      signal: options.signal,
    });
  }

  /** Fetch one leaks node — an entity, officer, intermediary or address. */
  async node(nodeId: string, options: NodeOptions = {}): Promise<JsonObject> {
    return this.transport.get(`/offshore-leaks/node/${seg(nodeId, 'nodeId')}`, {
      params: { name: options.name, node_type: options.nodeType },
      signal: options.signal,
    });
  }
}

/** Global LEI Foundation lookups — legal entity identifiers and parent chains. */
export class Gleif {
  constructor(private readonly transport: Transport) {}

  /** The company's LEI record and its direct and ultimate parents. */
  async company(companyNumber: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/gleif/company', {
      params: { company_number: seg(companyNumber, 'companyNumber') },
      signal: options.signal,
    });
  }
}
