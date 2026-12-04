/** Sector registries and jurisdiction reference data. */

import { seg, type Transport } from '../transport.js';
import type { JsonObject } from '../types.js';
import type { CallOptions } from './companies.js';

export interface CharityOptions extends CallOptions {
  /** Linked-charity suffix, an integer. Defaults to 0, the main charity. */
  suffix?: number;
}

/** Sector registries that {@link SectorRegistries.variantSearch} can search. */
export const SECTOR_REGISTRIES = ['gambling', 'hmrc_mlr', 'sra', 'cqc'] as const;
export type SectorRegistry = (typeof SECTOR_REGISTRIES)[number];

/**
 * Charity Commission for England and Wales lookups. A call can answer 503
 * "<Name> lookups are switched off." when the operator disables the registry.
 */
export class Charity {
  constructor(private readonly transport: Transport) {}

  /** Whether Charity Commission access is configured. */
  async status(options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/charity/status', options);
  }

  /** Search registered charities by name. */
  async search(q: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/charity/search', { params: { q }, signal: options.signal });
  }

  /** A charity's register entry. */
  async get(registrationNumber: string, options: CharityOptions = {}): Promise<JsonObject> {
    return this.transport.get(`/charity/charity/${seg(registrationNumber, 'registrationNumber')}`, {
      params: { suffix: options.suffix },
      signal: options.signal,
    });
  }

  /** The charity's registered trustees. */
  async trustees(registrationNumber: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get(
      `/charity/charity/${seg(registrationNumber, 'registrationNumber')}/trustees`,
      options,
    );
  }
}

/**
 * Sector-registry variant-name search: Gambling Commission, HMRC money-laundering
 * register, SRA and CQC. Matching is approximate, so treat results as candidates for
 * review. Works anonymously; limited to 24 requests per minute per IP and 60 per key.
 */
export class SectorRegistries {
  constructor(private readonly transport: Transport) {}

  /**
   * Search one sector registry for a company's name variants.
   *
   * @param registry One of `gambling`, `hmrc_mlr`, `sra`, `cqc`.
   * @throws {TypeError} `registry` is not one of those, or `companyNumber` is blank.
   */
  async variantSearch(
    registry: SectorRegistry,
    companyNumber: string,
    options: CallOptions = {},
  ): Promise<JsonObject> {
    if (!SECTOR_REGISTRIES.includes(registry)) {
      throw new TypeError(
        `registry must be one of ${SECTOR_REGISTRIES.join(', ')}, got '${String(registry)}'`,
      );
    }
    return this.transport.get(`/sector-registries/${seg(registry, 'registry')}/variant-search`, {
      params: { company_number: seg(companyNumber, 'companyNumber') },
      signal: options.signal,
    });
  }
}

/**
 * FATF high-risk and increased-monitoring jurisdiction reference data.
 *
 * Updated after each FATF plenary — roughly February, June and October.
 */
export class Jurisdictions {
  constructor(private readonly transport: Transport) {}

  /** The current FATF black list and grey list. */
  async list(options: CallOptions = {}): Promise<unknown> {
    return this.transport.get('/jurisdictions', options);
  }

  /** Whether one country is FATF-listed, and on which list. */
  async check(country: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/jurisdictions/check', {
      params: { country },
      signal: options.signal,
    });
  }
}

/** Offshore and shell-company jurisdiction reference data. */
export class OffshoreJurisdictions {
  constructor(private readonly transport: Transport) {}

  /** Known offshore jurisdictions and the keywords used to detect them. */
  async list(options: CallOptions = {}): Promise<unknown> {
    return this.transport.get('/offshore-jurisdictions', options);
  }

  /** Whether a name or address indicates an offshore jurisdiction. */
  async check(name: string, options: CallOptions = {}): Promise<JsonObject> {
    return this.transport.get('/offshore-jurisdictions/check', {
      params: { name },
      signal: options.signal,
    });
  }
}
