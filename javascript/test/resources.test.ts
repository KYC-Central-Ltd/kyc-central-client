/** Every resource method targets the URL and body the API documents. */

import { describe, expect, it, vi } from 'vitest';

import { KYCCentral, ServiceUnavailableError } from '../src/index.js';
import { BASE_URL, jsonResponse, mockFetch } from './helpers.js';

function client(): { client: KYCCentral; fetch: ReturnType<typeof mockFetch> } {
  const fetch = mockFetch([jsonResponse({})]);
  return { client: new KYCCentral({ apiKey: 'k', baseUrl: BASE_URL, fetch }), fetch };
}

const CASES: Array<[string, (c: KYCCentral) => Promise<unknown>, string]> = [
  ['companies.get', (c) => c.companies.get('00445790'), '/v1/companies/00445790'],
  ['companies.dossier', (c) => c.companies.dossier('00445790'), '/v1/companies/00445790/dossier'],
  [
    'companies.officers',
    (c) => c.companies.officers('00445790'),
    '/v1/companies/00445790/officers',
  ],
  [
    'companies.pscs',
    (c) => c.companies.pscs('00445790'),
    '/v1/companies/00445790/persons-with-significant-control',
  ],
  [
    'companies.pscStatements',
    (c) => c.companies.pscStatements('00445790'),
    '/v1/companies/00445790/persons-with-significant-control-statements',
  ],
  [
    'companies.pscChainDepth',
    (c) => c.companies.pscChainDepth('00445790'),
    '/v1/companies/00445790/psc-chain-depth',
  ],
  [
    'companies.pscChainTree',
    (c) => c.companies.pscChainTree('00445790'),
    '/v1/companies/00445790/psc-chain-tree',
  ],
  [
    'companies.officerCompanyMatches',
    (c) => c.companies.officerCompanyMatches('00445790'),
    '/v1/companies/00445790/officer-company-matches',
  ],
  ['companies.charges', (c) => c.companies.charges('00445790'), '/v1/companies/00445790/charges'],
  [
    'companies.charge',
    (c) => c.companies.charge('00445790', 'chg1'),
    '/v1/companies/00445790/charges/chg1',
  ],
  [
    'companies.chargeRegistrations',
    (c) => c.companies.chargeRegistrations('00445790'),
    '/v1/companies/00445790/charges/registrations',
  ],
  [
    'companies.extractChargeRegistration',
    (c) => c.companies.extractChargeRegistration('00445790', 'k1'),
    '/v1/companies/00445790/charges/registration',
  ],
  [
    'analysis.chargeRegistration',
    (c) => c.analysis.chargeRegistration('00445790', 'k1'),
    '/v1/analysis/charge-registration',
  ],
  ['reports.data', (c) => c.reports.data('00445790'), '/v1/billing/report-data'],
  [
    'companies.insolvency',
    (c) => c.companies.insolvency('00445790'),
    '/v1/companies/00445790/insolvency',
  ],
  [
    'companies.disqualifications',
    (c) => c.companies.disqualifications('00445790'),
    '/v1/companies/00445790/disqualifications',
  ],
  [
    'companies.officerDisqualification',
    (c) => c.companies.officerDisqualification('00445790', 'off1'),
    '/v1/companies/00445790/officers/off1/disqualification',
  ],
  [
    'companies.filingHistory',
    (c) => c.companies.filingHistory('00445790'),
    '/v1/companies/00445790/filing-history',
  ],
  [
    'companies.filingExtract',
    (c) => c.companies.filingExtract('00445790', 'tx1'),
    '/v1/companies/00445790/filing-history/tx1/extract',
  ],
  [
    'companies.statementOfCapital',
    (c) => c.companies.statementOfCapital('00445790'),
    '/v1/companies/00445790/statement-of-capital',
  ],
  ['ruleSets.list', (c) => c.ruleSets.list(), '/v1/rule-sets'],
  ['rules.list', (c) => c.rules.list(), '/v1/rules'],
  ['rules.fields', (c) => c.rules.fields(), '/v1/rules/fields'],
  ['jobs.get', (c) => c.jobs.get('job-1'), '/v1/jobs/job-1'],
  ['jurisdictions.list', (c) => c.jurisdictions.list(), '/v1/jurisdictions'],
  ['jurisdictions.check', (c) => c.jurisdictions.check('Iran'), '/v1/jurisdictions/check'],
  [
    'offshoreJurisdictions.list',
    (c) => c.offshoreJurisdictions.list(),
    '/v1/offshore-jurisdictions',
  ],
  ['sanctions.status', (c) => c.sanctions.status(), '/v1/sanctions/status'],
  ['sanctions.meta', (c) => c.sanctions.meta(), '/v1/sanctions/meta'],
  ['sanctions.screen', (c) => c.sanctions.screen('Alice'), '/v1/sanctions/screen'],
  ['sanctions.entities', (c) => c.sanctions.entities(), '/v1/sanctions/entities'],
  ['news.screenCompany', (c) => c.news.screenCompany('00445790'), '/v1/news/screen-company'],
  ['offshoreLeaks.status', (c) => c.offshoreLeaks.status(), '/v1/offshore-leaks/status'],
  ['offshoreLeaks.node', (c) => c.offshoreLeaks.node('n1'), '/v1/offshore-leaks/node/n1'],
  [
    'offshoreLeaks.screenCompany',
    (c) => c.offshoreLeaks.screenCompany('00445790'),
    '/v1/offshore-leaks/screen-company',
  ],
  ['gleif.company', (c) => c.gleif.company('00445790'), '/v1/gleif/company'],
  ['charity.status', (c) => c.charity.status(), '/v1/charity/status'],
  ['charity.search', (c) => c.charity.search('oxfam'), '/v1/charity/search'],
  ['charity.get', (c) => c.charity.get('1234'), '/v1/charity/charity/1234'],
  ['charity.trustees', (c) => c.charity.trustees('1234'), '/v1/charity/charity/1234/trustees'],
  [
    'companies.chargeFilings',
    (c) => c.companies.chargeFilings('00445790'),
    '/v1/companies/00445790/charges/filings',
  ],
  [
    'companies.parentRegisters',
    (c) => c.companies.parentRegisters('00445790'),
    '/v1/companies/00445790/ownership/parent-registers',
  ],
  [
    'sanctions.screenCompany',
    (c) => c.sanctions.screenCompany('00445790'),
    '/v1/sanctions/screen-company',
  ],
  ['news.screenEntities', (c) => c.news.screenEntities('00445790'), '/v1/news/screen-entities'],
  [
    'news.searchEntitiesResult',
    (c) => c.news.searchEntitiesResult('s1'),
    '/v1/news/search-entities/s1',
  ],
  [
    'news.resolvedLinks',
    (c) => c.news.resolvedLinks(['https://example.test/a']),
    '/v1/news/resolved-links',
  ],
  [
    'sectorRegistries.variantSearch',
    (c) => c.sectorRegistries.variantSearch('hmrc_mlr', '00445790'),
    '/v1/sector-registries/hmrc_mlr/variant-search',
  ],
  ['analysis.status', (c) => c.analysis.status(), '/v1/analysis/status'],
  ['dataSourceHealth', (c) => c.dataSourceHealth(), '/health/data-sources'],
];

describe('endpoint routing', () => {
  it.each(CASES)('%s hits %s', async (_name, call, path) => {
    const { client: c, fetch } = client();
    await call(c);
    expect(new URL(fetch.mock.calls[0]![0]).pathname).toBe(path);
  });
});

describe('new endpoints', () => {
  it('sends repeated singular overseas-entity link keys on parentRegisters', async () => {
    const { client: c, fetch } = client();
    await c.companies.parentRegisters('00445790', {
      confirmedOverseasEntityLinks: ['a', 'b'],
      dismissedOverseasEntityLinks: ['c'],
    });
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.search).toBe(
      '?confirmed_overseas_entity_link=a&confirmed_overseas_entity_link=b&dismissed_overseas_entity_link=c',
    );
  });

  it('sends company_number and purpose on sanctions.screenCompany and news.screenEntities', async () => {
    const { client: c, fetch } = client();
    await c.sanctions.screenCompany('00445790', { purpose: 'other', purposeText: 'why' });
    await c.news.screenEntities('00445790', { dismissedOverseasEntityLinks: ['x'] });
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe(
      '?company_number=00445790&purpose=other&purpose_text=why',
    );
    expect(new URL(fetch.mock.calls[1]![0]).search).toBe(
      '?company_number=00445790&dismissed_overseas_entity_link=x',
    );
  });

  it('posts resolved-links urls and validates the count', async () => {
    const { client: c, fetch } = client();
    await c.news.resolvedLinks(['https://example.test/a']);
    expect(fetch.mock.calls[0]![1]!.method).toBe('POST');
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      urls: ['https://example.test/a'],
    });
    await expect(c.news.resolvedLinks([])).rejects.toThrow(TypeError);
    await expect(c.news.resolvedLinks(Array(201).fill('u'))).rejects.toThrow(/at most 200/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('validates the sector registry and path segments client-side', async () => {
    const { client: c, fetch } = client();
    await expect(c.sectorRegistries.variantSearch('fca' as never, '00445790')).rejects.toThrow(
      /registry must be one of/,
    );
    await expect(c.news.searchEntitiesResult(' ')).rejects.toThrow(/searchId/);
    for (const registry of ['gambling', 'hmrc_mlr', 'sra', 'cqc'] as const) {
      await c.sectorRegistries.variantSearch(registry, '00445790');
    }
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe('?company_number=00445790');
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});

describe('purpose, company context and entity search', () => {
  it('sends purpose and companyNumber on a GET', async () => {
    const { client: c, fetch } = client();
    await c.sanctions.screen('Alice', {
      companyNumber: '00445790',
      purpose: 'other',
      purposeText: 'vendor check',
    });
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe(
      '?name=Alice&company_number=00445790&purpose=other&purpose_text=vendor+check',
    );
  });

  it('sends purpose in the query and names in the body on a POST', async () => {
    const { client: c, fetch } = client();
    await c.offshoreLeaks.screenNames(['Alice'], {
      companyNumber: '00445790',
      purpose: 'cdd_onboarding',
    });
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe(
      '?company_number=00445790&purpose=cdd_onboarding',
    );
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({ names: ['Alice'] });
  });

  it('sends purpose on the disqualification, node and company-mode calls', async () => {
    const { client: c, fetch } = client();
    await c.companies.disqualifications('00445790', { purpose: 'fraud_prevention' });
    await c.companies.officerDisqualification('00445790', 'o1', { purpose: 'fraud_prevention' });
    await c.offshoreLeaks.node('n1', { companyNumber: '00445790', purpose: 'fraud_prevention' });
    await c.news.screenCompany('00445790', { purpose: 'fraud_prevention' });
    await c.offshoreLeaks.screenCompany('00445790', { purpose: 'fraud_prevention' });
    const searches = fetch.mock.calls.map((call) => new URL(call[0]).search);
    expect(searches).toEqual([
      '?purpose=fraud_prevention',
      '?purpose=fraud_prevention',
      '?company_number=00445790&purpose=fraud_prevention',
      '?company_number=00445790&purpose=fraud_prevention',
      '?company_number=00445790&purpose=fraud_prevention',
    ]);
  });

  it('puts purpose in the body of analysis.company and reports.data, only when set', async () => {
    const { client: c, fetch } = client();
    await c.analysis.company('00445790', { purpose: 'other', purposeText: 'why' });
    await c.reports.data('00445790', { purpose: 'ongoing_monitoring' });
    await c.analysis.company('00445790');
    const body = (i: number) => JSON.parse(fetch.mock.calls[i]![1]!.body as string);
    expect(body(0)).toEqual({ company_number: '00445790', purpose: 'other', purpose_text: 'why' });
    expect(body(1)).toEqual({ company_number: '00445790', purpose: 'ongoing_monitoring' });
    expect(body(2)).toEqual({ company_number: '00445790' });
  });

  it('sends repeated singular overseas-entity keys on pscChainTree', async () => {
    const { client: c, fetch } = client();
    await c.companies.pscChainTree('00445790', {
      confirmedOverseasEntityLinks: ['a||OE1', 'b||OE2'],
      dismissedOverseasEntityLinks: ['c||OE3'],
    });
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe(
      '?confirmed_overseas_entity_link=a%7C%7COE1&confirmed_overseas_entity_link=b%7C%7COE2&dismissed_overseas_entity_link=c%7C%7COE3',
    );
  });

  it('sends group, sources and waitSeconds on searchEntities', async () => {
    const { client: c, fetch } = client();
    await c.news.searchEntities(
      [
        {
          key: ' k1 ',
          names: ['Acme Ltd'],
          group: 'company',
          sources: [{ label: 'PSC', detail: 'corporate' }, { label: 'Officer' }],
        },
        { key: 'k2', names: ['A Person'], group: 'people' },
        { key: 'k3', names: ['Plain'] },
      ],
      { waitSeconds: 10, companyNumber: '00445790', purpose: 'cdd_onboarding' },
    );
    expect(new URL(fetch.mock.calls[0]![0]).search).toBe(
      '?company_number=00445790&purpose=cdd_onboarding',
    );
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      entities: [
        {
          key: 'k1',
          names: ['Acme Ltd'],
          group: 'company',
          sources: [{ label: 'PSC', detail: 'corporate' }, { label: 'Officer' }],
        },
        { key: 'k2', names: ['A Person'], group: 'people' },
        { key: 'k3', names: ['Plain'] },
      ],
      wait_seconds: 10,
    });
  });

  it('omits a null group or sources on searchEntities, like the other clients', async () => {
    const { client: c, fetch } = client();
    await c.news.searchEntities([
      { key: 'k', names: ['x'], group: null as never, sources: null as never },
    ]);
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      entities: [{ key: 'k', names: ['x'] }],
    });
  });

  it('validates entity group and waitSeconds without a request', async () => {
    const { client: c, fetch } = client();
    const entity = { key: 'k', names: ['x'] };
    await expect(c.news.searchEntities([{ ...entity, group: 'firms' as never }])).rejects.toThrow(
      /group must be one of/,
    );
    for (const waitSeconds of [0, 0.5, 31, Number.NaN]) {
      await expect(c.news.searchEntities([entity], { waitSeconds })).rejects.toThrow(
        /waitSeconds must be between 1 and 30/,
      );
    }
    await expect(c.news.searchEntities([{ key: '', names: ['x'] }])).rejects.toThrow(/key/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('request bodies', () => {
  it('posts a names body for batch sanctions screening', async () => {
    const { client: c, fetch } = client();
    await c.sanctions.screenNames(['Alice Example', '  Bob Example  ', '']);

    const body = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
    // Blank entries dropped, surrounding whitespace trimmed.
    expect(body).toEqual({ names: ['Alice Example', 'Bob Example'] });
  });

  it('rejects empty name batches', async () => {
    const { client: c } = client();
    await expect(c.sanctions.screenNames([])).rejects.toThrow(/at least one/);
    await expect(c.offshoreLeaks.screenNames(['', '  '])).rejects.toThrow(/at least one/);
  });

  it('enforces the documented batch cap', async () => {
    const { client: c } = client();
    const names = Array.from({ length: 501 }, (_, i) => `name ${i}`);
    await expect(c.sanctions.screenNames(names)).rejects.toThrow(/at most 500/);
  });

  it('validates the entity search shape', async () => {
    const { client: c, fetch } = client();
    await c.news.searchEntities([{ key: 'psc-1', names: ['Alice Example', 'A. Example'] }]);

    const body = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
    expect(body).toEqual({ entities: [{ key: 'psc-1', names: ['Alice Example', 'A. Example'] }] });

    await expect(c.news.searchEntities([{ key: '', names: ['Alice'] }])).rejects.toThrow(/'key'/);
    await expect(c.news.searchEntities([{ key: 'psc-1', names: [] }])).rejects.toThrow(
      /at least one name/,
    );
  });

  it('builds the analysis body', async () => {
    const { client: c, fetch } = client();
    await c.analysis.company('00445790', { ruleSetId: 'quick', sections: ['ownership'] });

    const body = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
    expect(body).toEqual({
      company_number: '00445790',
      rule_set_id: 'quick',
      sections: ['ownership'],
    });
  });

  it('validates the filing extract mode', async () => {
    const { client: c } = client();
    await expect(
      c.analysis.filingExtract('00445790', 'tx1', { mode: 'summarise' as never }),
    ).rejects.toThrow(/mode must be one of/);
  });

  it('sends a single-string advanced search filter once', async () => {
    const { client: c, fetch } = client();
    await c.companies.advancedSearch({
      companyNameIncludes: 'tesco',
      companyStatus: 'active',
      companyType: 'ltd',
      sicCodes: '47110',
    });

    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.searchParams.getAll('company_status')).toEqual(['active']);
    expect(url.searchParams.getAll('company_type')).toEqual(['ltd']);
    expect(url.searchParams.getAll('sic_codes')).toEqual(['47110']);
    expect(url.searchParams.get('company_name_includes')).toBe('tesco');
  });

  it('sends the charge key trimmed when extracting a registration', async () => {
    const { client: c, fetch } = client();
    await c.companies.extractChargeRegistration('00445790', '  094462310004 ');

    expect(fetch.mock.calls[0]![1]!.method).toBe('POST');
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      charge_key: '094462310004',
    });
  });

  it('builds the charge registration analysis body', async () => {
    const { client: c, fetch } = client();
    await c.analysis.chargeRegistration('00445790', ' k1 ');
    await c.analysis.chargeRegistration('00445790', 'k1', { provider: 'claude' });

    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      company_number: '00445790',
      charge_key: 'k1',
    });
    expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toEqual({
      company_number: '00445790',
      charge_key: 'k1',
      provider: 'claude',
    });
  });

  it.each(['', '   '])('rejects blank charge key %j without a request', async (key) => {
    const { client: c, fetch } = client();
    await expect(c.companies.extractChargeRegistration('00445790', key)).rejects.toThrow(
      /chargeKey must be a non-empty string/,
    );
    await expect(c.analysis.chargeRegistration('00445790', key)).rejects.toThrow(
      /chargeKey must be a non-empty string/,
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('joins report sections and rule sets with commas', async () => {
    const { client: c, fetch } = client();
    await c.reports.data('00445790', {
      sections: ['assessment', 'sanctions'],
      ruleSetIds: ['quick', 'strict'],
      aiProvider: 'claude',
      context: { accepted_gaps: ['sanctions'] },
    });

    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      company_number: '00445790',
      sections: 'assessment,sanctions',
      rule_set_ids: 'quick,strict',
      ai_provider: 'claude',
      context: { accepted_gaps: ['sanctions'] },
    });
  });

  it('passes report strings through and omits unset keys', async () => {
    const { client: c, fetch } = client();
    await c.reports.data('00445790', { sections: 'assessment,gleif', ruleSetIds: [] });
    await c.reports.data('00445790');

    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      company_number: '00445790',
      sections: 'assessment,gleif',
    });
    expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toEqual({
      company_number: '00445790',
    });
  });

  it('does not retry a report that answers 503 with a long Retry-After', async () => {
    const limited = new Response('{"detail":"required check unavailable"}', {
      status: 503,
      headers: { 'content-type': 'application/json', 'Retry-After': '300' },
    });
    const fetch = mockFetch([limited, jsonResponse({})]);
    const c = new KYCCentral({ apiKey: 'k', baseUrl: BASE_URL, fetch });

    await expect(c.reports.data('00445790')).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ServiceUnavailableError);
      expect((error as ServiceUnavailableError).retryAfter).toBe(300);
      return true;
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('AI endpoint timeouts', () => {
  const calls: Array<[string, (c: KYCCentral, opts?: { timeoutMs?: number }) => Promise<unknown>]> =
    [
      ['analysis.company', (c, o) => c.analysis.company('00445790', o)],
      ['analysis.adverseMediaOverview', (c, o) => c.analysis.adverseMediaOverview('00445790', o)],
      ['analysis.filingExtract', (c, o) => c.analysis.filingExtract('00445790', 'tx1', o)],
      ['analysis.chargeRegistration', (c, o) => c.analysis.chargeRegistration('00445790', 'k1', o)],
      ['reports.data', (c, o) => c.reports.data('00445790', o)],
    ];

  const timeoutsFor = async (
    run: (c: KYCCentral) => Promise<unknown>,
    clientTimeout?: number,
  ): Promise<number[]> => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    try {
      const fetch = mockFetch([jsonResponse({})]);
      const c = new KYCCentral({
        apiKey: 'k',
        baseUrl: BASE_URL,
        fetch,
        timeoutMs: clientTimeout,
      });
      await run(c);
      return spy.mock.calls.map((call) => call[0]);
    } finally {
      spy.mockRestore();
    }
  };

  it.each(calls)('%s defaults to 120 s', async (_name, call) => {
    expect(await timeoutsFor((c) => call(c))).toEqual([120_000]);
  });

  it.each(calls)('%s honours a per-call timeout', async (_name, call) => {
    expect(await timeoutsFor((c) => call(c, { timeoutMs: 5_000 }))).toEqual([5_000]);
  });

  it.each(calls)('%s keeps a larger client timeout', async (_name, call) => {
    expect(await timeoutsFor((c) => call(c), 300_000)).toEqual([300_000]);
  });

  it.each(calls)('%s rejects a non-positive timeout without a request', async (_name, call) => {
    const fetch = mockFetch([jsonResponse({})]);
    const c = new KYCCentral({ apiKey: 'k', baseUrl: BASE_URL, fetch });
    await expect(call(c, { timeoutMs: 0 })).rejects.toThrow(TypeError);
    await expect(call(c, { timeoutMs: -1 })).rejects.toThrow(/greater than 0/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('leaves other endpoints on the client timeout', async () => {
    expect(await timeoutsFor((c) => c.ruleSets.list())).toEqual([30_000]);
  });
});
