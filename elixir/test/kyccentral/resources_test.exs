defmodule KYCCentral.ResourcesTest do
  @moduledoc "Every resource function targets the URL and body the API documents."

  use ExUnit.Case, async: true

  alias KYCCentral.{Error, Stub}

  # Stored as module/function/extra-argument tuples rather than anonymous
  # functions: the list is escaped into generated tests at compile time, and
  # closures cannot be escaped.
  @routes [
    {KYCCentral.Companies, :get, ["00445790"], "/v1/companies/00445790"},
    {KYCCentral.Companies, :dossier, ["00445790"], "/v1/companies/00445790/dossier"},
    {KYCCentral.Companies, :officers, ["00445790"], "/v1/companies/00445790/officers"},
    {KYCCentral.Companies, :officer_company_matches, ["00445790"],
     "/v1/companies/00445790/officer-company-matches"},
    {KYCCentral.Companies, :pscs, ["00445790"],
     "/v1/companies/00445790/persons-with-significant-control"},
    {KYCCentral.Companies, :psc_statements, ["00445790"],
     "/v1/companies/00445790/persons-with-significant-control-statements"},
    {KYCCentral.Companies, :psc_chain_depth, ["00445790"],
     "/v1/companies/00445790/psc-chain-depth"},
    {KYCCentral.Companies, :psc_chain_tree, ["00445790"],
     "/v1/companies/00445790/psc-chain-tree"},
    {KYCCentral.Companies, :charges, ["00445790"], "/v1/companies/00445790/charges"},
    {KYCCentral.Companies, :charge_filings, ["00445790"],
     "/v1/companies/00445790/charges/filings"},
    {KYCCentral.Companies, :parent_registers, ["00445790"],
     "/v1/companies/00445790/ownership/parent-registers"},
    {KYCCentral.Companies, :charge, ["00445790", "chg1"], "/v1/companies/00445790/charges/chg1"},
    {KYCCentral.Companies, :charge_registrations, ["00445790"],
     "/v1/companies/00445790/charges/registrations"},
    {KYCCentral.Companies, :extract_charge_registration, ["00445790", "094462310004"],
     "/v1/companies/00445790/charges/registration"},
    {KYCCentral.Companies, :insolvency, ["00445790"], "/v1/companies/00445790/insolvency"},
    {KYCCentral.Companies, :disqualifications, ["00445790"],
     "/v1/companies/00445790/disqualifications"},
    {KYCCentral.Companies, :officer_disqualification, ["00445790", "off1"],
     "/v1/companies/00445790/officers/off1/disqualification"},
    {KYCCentral.Companies, :officer_appointments, ["off1"],
     "/v1/companies/officers/off1/appointments"},
    {KYCCentral.Companies, :filing_history, ["00445790"],
     "/v1/companies/00445790/filing-history"},
    {KYCCentral.Companies, :filing_extract, ["00445790", "tx1"],
     "/v1/companies/00445790/filing-history/tx1/extract"},
    {KYCCentral.Companies, :statement_of_capital, ["00445790"],
     "/v1/companies/00445790/statement-of-capital"},
    {KYCCentral.Companies, :search, ["tesco"], "/v1/companies/search"},
    {KYCCentral.Companies, :search_officers, ["smith"], "/v1/companies/search/officers"},
    {KYCCentral.Companies, :advanced_search, [], "/v1/companies/advanced-search"},
    {KYCCentral.RuleSets, :list, [], "/v1/rule-sets"},
    {KYCCentral.Rules, :list, [], "/v1/rules"},
    {KYCCentral.Rules, :fields, [], "/v1/rules/fields"},
    {KYCCentral.Jobs, :get, ["job-1"], "/v1/jobs/job-1"},
    {KYCCentral.Jurisdictions, :list, [], "/v1/jurisdictions"},
    {KYCCentral.Jurisdictions, :check, ["Iran"], "/v1/jurisdictions/check"},
    {KYCCentral.OffshoreJurisdictions, :list, [], "/v1/offshore-jurisdictions"},
    {KYCCentral.OffshoreJurisdictions, :check, ["Panama"], "/v1/offshore-jurisdictions/check"},
    {KYCCentral.Sanctions, :status, [], "/v1/sanctions/status"},
    {KYCCentral.Sanctions, :meta, [], "/v1/sanctions/meta"},
    {KYCCentral.Sanctions, :screen, ["Alice"], "/v1/sanctions/screen"},
    {KYCCentral.Sanctions, :entities, [], "/v1/sanctions/entities"},
    {KYCCentral.Sanctions, :screen_company, ["00445790"], "/v1/sanctions/screen-company"},
    {KYCCentral.News, :screen_entities, ["00445790"], "/v1/news/screen-entities"},
    {KYCCentral.News, :search_entities_result, ["s-1"], "/v1/news/search-entities/s-1"},
    {KYCCentral.News, :resolved_links, [["https://news.google.com/goto/1"]],
     "/v1/news/resolved-links"},
    {KYCCentral.SectorRegistries, :variant_search, ["gambling", "00445790"],
     "/v1/sector-registries/gambling/variant-search"},
    {KYCCentral.News, :screen_company, ["00445790"], "/v1/news/screen-company"},
    {KYCCentral.OffshoreLeaks, :status, [], "/v1/offshore-leaks/status"},
    {KYCCentral.OffshoreLeaks, :node, ["n1"], "/v1/offshore-leaks/node/n1"},
    {KYCCentral.OffshoreLeaks, :screen_company, ["00445790"],
     "/v1/offshore-leaks/screen-company"},
    {KYCCentral.GLEIF, :company, ["00445790"], "/v1/gleif/company"},
    {KYCCentral.Charity, :status, [], "/v1/charity/status"},
    {KYCCentral.Charity, :search, ["oxfam"], "/v1/charity/search"},
    {KYCCentral.Charity, :get, ["1234"], "/v1/charity/charity/1234"},
    {KYCCentral.Charity, :trustees, ["1234"], "/v1/charity/charity/1234/trustees"},
    {KYCCentral.Analysis, :status, [], "/v1/analysis/status"},
    {KYCCentral.Analysis, :charge_registration, ["00445790", "094462310004"],
     "/v1/analysis/charge-registration"},
    {KYCCentral.Reports, :data, ["00445790"], "/v1/billing/report-data"},
    {KYCCentral, :data_source_health, [], "/health/data-sources"}
  ]

  for {module, function, args, path} <- @routes do
    test "#{inspect(module)}.#{function} hits #{path}" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = apply(unquote(module), unquote(function), [client | unquote(args)])
      assert Stub.path(agent) == unquote(path)
    end
  end

  describe "batch screening bodies" do
    test "posts a names body" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Sanctions.screen_names(client, ["Alice Example", "  Bob Example  ", ""])

      # Blank entries dropped, surrounding whitespace trimmed.
      assert Stub.body(agent) == %{"names" => ["Alice Example", "Bob Example"]}
      assert Stub.path(agent) == "/v1/sanctions/screen-names"
    end

    test "rejects an empty batch before making a request" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:error, %Error{kind: :invalid_argument}} =
               KYCCentral.Sanctions.screen_names(client, [])

      assert {:error, %Error{kind: :invalid_argument}} =
               KYCCentral.OffshoreLeaks.screen_names(client, ["", "   "])

      assert Stub.call_count(agent) == 0
    end

    test "enforces the documented batch cap" do
      {client, _agent} = Stub.client([Stub.json(%{})])
      names = Enum.map(1..501, &"name #{&1}")

      assert {:error, %Error{kind: :invalid_argument, message: message}} =
               KYCCentral.Sanctions.screen_names(client, names)

      assert message =~ "at most 500"
    end

    test "adverse media has no client-side cap, since the API's is tunable" do
      {client, agent} = Stub.client([Stub.json(%{})])
      names = Enum.map(1..501, &"name #{&1}")

      assert {:ok, _} = KYCCentral.News.search_names(client, names)
      assert length(Stub.body(agent)["names"]) == 501
    end
  end

  describe "entity search" do
    test "accepts atom- and string-keyed entities" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.News.search_entities(client, [
                 %{key: "psc-1", names: ["Alice Example", "A. Example"]},
                 %{"key" => "psc-2", "names" => ["Bob Example"]}
               ])

      assert Stub.body(agent) == %{
               "entities" => [
                 %{"key" => "psc-1", "names" => ["Alice Example", "A. Example"]},
                 %{"key" => "psc-2", "names" => ["Bob Example"]}
               ]
             }
    end

    test "validates the entity shape" do
      {client, _agent} = Stub.client([Stub.json(%{})])

      assert {:error, %Error{kind: :invalid_argument, message: key_message}} =
               KYCCentral.News.search_entities(client, [%{names: ["Alice"]}])

      assert key_message =~ ":key"

      assert {:error, %Error{kind: :invalid_argument, message: names_message}} =
               KYCCentral.News.search_entities(client, [%{key: "psc-1", names: []}])

      assert names_message =~ "at least one name"

      assert {:error, %Error{kind: :invalid_argument}} =
               KYCCentral.News.search_entities(client, [])
    end
  end

  describe "new endpoints" do
    test "parent_registers sends repeated singular overseas-entity keys" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Companies.parent_registers(client, "00445790",
                 confirmed_overseas_entity_links: ["Acme Ltd||OE000001", "Beta Inc||OE000002"],
                 dismissed_overseas_entity_links: ["Gamma SA||OE000003"]
               )

      assert Stub.query_values(agent, "confirmed_overseas_entity_link") ==
               ["Acme Ltd||OE000001", "Beta Inc||OE000002"]

      assert Stub.query_values(agent, "dismissed_overseas_entity_link") == ["Gamma SA||OE000003"]
    end

    test "sanctions screen_company and news screen_entities send the company number" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Sanctions.screen_company(client, "00445790",
                 purpose: "other",
                 purpose_text: "ad hoc"
               )

      assert {:ok, _} =
               KYCCentral.News.screen_entities(client, "00445790",
                 confirmed_overseas_entity_links: ["A||OE1"],
                 purpose: "cdd_onboarding"
               )

      assert Stub.query(agent, 0) ==
               [{"company_number", "00445790"}, {"purpose", "other"}, {"purpose_text", "ad hoc"}]

      assert Stub.query(agent, 1) ==
               [
                 {"company_number", "00445790"},
                 {"confirmed_overseas_entity_link", "A||OE1"},
                 {"purpose", "cdd_onboarding"}
               ]
    end

    test "search_entities_result validates the search id as a path segment" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:error, %Error{kind: :invalid_argument}} =
               KYCCentral.News.search_entities_result(client, "  ")

      assert {:ok, _} = KYCCentral.News.search_entities_result(client, "a/b c")
      assert Stub.path(agent) == "/v1/news/search-entities/a%2Fb%20c"
      assert Stub.call_count(agent) == 1
    end

    test "resolved_links posts the urls and enforces 1 to 200 entries" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.News.resolved_links(client, ["https://g.example/1"])
      assert Stub.call(agent).method == :post
      assert Stub.body(agent) == %{"urls" => ["https://g.example/1"]}

      assert {:error, %Error{kind: :invalid_argument}} =
               KYCCentral.News.resolved_links(client, [])

      assert {:error, %Error{kind: :invalid_argument, message: message}} =
               KYCCentral.News.resolved_links(
                 client,
                 Enum.map(1..201, &"https://g.example/#{&1}")
               )

      assert message =~ "at most 200"

      assert {:ok, _} =
               KYCCentral.News.resolved_links(
                 client,
                 Enum.map(1..200, &"https://g.example/#{&1}")
               )

      assert Stub.call_count(agent) == 2
    end

    test "variant_search accepts the four registries and rejects anything else" do
      {client, agent} = Stub.client([Stub.json(%{})])

      for registry <- ~w(gambling hmrc_mlr sra cqc) do
        assert {:ok, _} = KYCCentral.SectorRegistries.variant_search(client, registry, "00445790")
      end

      assert Stub.query_value(agent, "company_number", 3) == "00445790"
      assert Stub.path(agent, 1) == "/v1/sector-registries/hmrc_mlr/variant-search"

      assert {:error, %Error{kind: :invalid_argument, message: message}} =
               KYCCentral.SectorRegistries.variant_search(client, "fca", "00445790")

      assert message =~ "gambling, hmrc_mlr, sra, cqc"
      assert Stub.call_count(agent) == 4
    end
  end

  describe "purpose and company_number parameters" do
    test "a purpose-carrying GET sends the exact query string" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Sanctions.screen(client, "Alice Example",
                 company_number: "00445790",
                 purpose: "other",
                 purpose_text: "ad hoc"
               )

      url = Stub.call(agent).url

      assert url ==
               "https://api.test.invalid/v1/sanctions/screen?name=Alice+Example" <>
                 "&company_number=00445790&purpose=other&purpose_text=ad+hoc"
    end

    test "a purpose-carrying POST puts purpose in the query and names in the body" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Sanctions.screen_names(client, ["Alice Example"],
                 company_number: "00445790",
                 purpose: "cdd_onboarding"
               )

      assert Stub.call(agent).url ==
               "https://api.test.invalid/v1/sanctions/screen-names" <>
                 "?company_number=00445790&purpose=cdd_onboarding"

      assert Stub.body(agent) == %{"names" => ["Alice Example"]}
    end

    test "params are omitted when unset" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.Sanctions.screen_names(client, ["Alice Example"])
      assert {:ok, _} = KYCCentral.News.search_names(client, ["Alice Example"])
      assert {:ok, _} = KYCCentral.Sanctions.entities(client)

      for index <- 0..2, do: assert(Stub.query(agent, index) == [])
    end

    test "every other purpose-carrying route sends purpose and purpose_text" do
      {client, agent} = Stub.client([Stub.json(%{})])
      opts = [purpose: "other", purpose_text: "why"]
      entity = [%{key: "k", names: ["Alice"]}]

      assert {:ok, _} = KYCCentral.Sanctions.entities(client, opts ++ [company_number: "1"])
      assert {:ok, _} = KYCCentral.News.search_names(client, ["Alice"], opts)
      assert {:ok, _} = KYCCentral.News.search_entities(client, entity, opts)
      assert {:ok, _} = KYCCentral.News.screen_company(client, "00445790", opts)
      assert {:ok, _} = KYCCentral.OffshoreLeaks.screen_names(client, ["Alice"], opts)
      assert {:ok, _} = KYCCentral.OffshoreLeaks.screen_company(client, "00445790", opts)

      assert {:ok, _} =
               KYCCentral.OffshoreLeaks.node(client, "n1", opts ++ [company_number: "00445790"])

      assert {:ok, _} = KYCCentral.Companies.disqualifications(client, "00445790", opts)

      assert {:ok, _} =
               KYCCentral.Companies.officer_disqualification(client, "00445790", "o1", opts)

      for index <- 0..8 do
        assert Stub.query_value(agent, "purpose", index) == "other"
        assert Stub.query_value(agent, "purpose_text", index) == "why"
      end

      assert Stub.query_value(agent, "company_number", 0) == "1"
      assert Stub.query_value(agent, "company_number", 6) == "00445790"
    end

    test "purposes lists the documented values" do
      assert KYCCentral.purposes() ==
               ~w(cdd_onboarding ongoing_monitoring counterparty_check sanctions_compliance
                  fraud_prevention other)
    end

    test "analysis.company and reports.data carry purpose in the body only when set" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Analysis.company(client, "00445790",
                 purpose: "other",
                 purpose_text: "why"
               )

      assert {:ok, _} = KYCCentral.Reports.data(client, "00445790", purpose: "cdd_onboarding")
      assert {:ok, _} = KYCCentral.Analysis.company(client, "00445790")

      assert Stub.body(agent, 0) == %{
               "company_number" => "00445790",
               "purpose" => "other",
               "purpose_text" => "why"
             }

      assert Stub.body(agent, 1) == %{
               "company_number" => "00445790",
               "purpose" => "cdd_onboarding"
             }

      assert Stub.body(agent, 2) == %{"company_number" => "00445790"}
    end

    test "psc_chain_tree sends repeated singular overseas-entity keys" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Companies.psc_chain_tree(client, "00445790",
                 confirmed_overseas_entity_links: ["A||OE1", "B||OE2"],
                 dismissed_overseas_entity_links: ["C||OE3"]
               )

      assert Stub.query_values(agent, "confirmed_overseas_entity_link") == ["A||OE1", "B||OE2"]
      assert Stub.query_values(agent, "dismissed_overseas_entity_link") == ["C||OE3"]
    end
  end

  describe "entity search group, sources and wait_seconds" do
    test "sends group, sources and wait_seconds, and company_number in the query" do
      {client, agent} = Stub.client([Stub.json(%{"status" => "pending", "search_id" => "s1"})])

      sources = [%{label: "Officer", detail: "Director"}, %{"label" => "PSC"}]

      assert {:ok, _} =
               KYCCentral.News.search_entities(
                 client,
                 [
                   %{key: "e1", names: ["Alice Example"], group: "people", sources: sources},
                   %{"key" => "e2", "names" => ["Acme Ltd"], "group" => "company"},
                   %{key: "e3", names: ["Plain"]}
                 ],
                 wait_seconds: 10,
                 company_number: "00445790",
                 purpose: "cdd_onboarding"
               )

      assert Stub.body(agent) == %{
               "entities" => [
                 %{
                   "key" => "e1",
                   "names" => ["Alice Example"],
                   "group" => "people",
                   "sources" => [
                     %{"label" => "Officer", "detail" => "Director"},
                     %{"label" => "PSC"}
                   ]
                 },
                 %{"key" => "e2", "names" => ["Acme Ltd"], "group" => "company"},
                 %{"key" => "e3", "names" => ["Plain"]}
               ],
               "wait_seconds" => 10
             }

      assert Stub.query(agent) == [
               {"company_number", "00445790"},
               {"purpose", "cdd_onboarding"}
             ]
    end

    test "rejects a bad group or wait_seconds before any request" do
      {client, agent} = Stub.client([Stub.json(%{})])
      entity = [%{key: "e1", names: ["Alice"]}]

      assert {:error, %Error{kind: :invalid_argument, message: message}} =
               KYCCentral.News.search_entities(client, [%{key: "e1", names: ["A"], group: "x"}])

      assert message =~ "company, people"

      for bad <- [0, 0.5, 31, "5"] do
        assert {:error, %Error{kind: :invalid_argument, message: wait_message}} =
                 KYCCentral.News.search_entities(client, entity, wait_seconds: bad)

        assert wait_message =~ "1 to 30"
      end

      assert {:ok, _} = KYCCentral.News.search_entities(client, entity, wait_seconds: 1)
      assert {:ok, _} = KYCCentral.News.search_entities(client, entity, wait_seconds: 30)
      assert Stub.call_count(agent) == 2
    end
  end

  describe "analysis and docs" do
    test "builds the analysis body" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Analysis.company(client, "00445790",
                 rule_set_id: "quick",
                 sections: ["ownership"]
               )

      assert Stub.body(agent) == %{
               "company_number" => "00445790",
               "rule_set_id" => "quick",
               "sections" => ["ownership"]
             }
    end

    test "validates the filing extract mode" do
      {client, _agent} = Stub.client([Stub.json(%{})])

      assert {:error, %Error{kind: :invalid_argument, message: message}} =
               KYCCentral.Analysis.filing_extract(client, "00445790", "tx1", mode: "summarise")

      assert message =~ "must be one of"
    end

    test "defaults the filing extract mode to extract" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.Analysis.filing_extract(client, "00445790", "tx1")
      assert Stub.body(agent)["mode"] == "extract"
    end

    test "AI endpoints default to a 120 second timeout" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.Analysis.company(client, "00445790")
      assert {:ok, _} = KYCCentral.Analysis.adverse_media_overview(client, "00445790")
      assert {:ok, _} = KYCCentral.Analysis.filing_extract(client, "00445790", "tx1")

      assert {:ok, _} =
               KYCCentral.Analysis.charge_registration(client, "00445790", "094462310004")

      assert {:ok, _} = KYCCentral.Reports.data(client, "00445790")

      for index <- 0..4, do: assert(Stub.call(agent, index).receive_timeout == 120_000)
    end

    test "other endpoints keep the client timeout" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.RuleSets.list(client)
      assert Stub.call(agent).receive_timeout == 30_000
    end

    test "a per-call :receive_timeout overrides the default" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.Analysis.company(client, "00445790", receive_timeout: 5_000)

      assert {:ok, _} =
               KYCCentral.Analysis.charge_registration(client, "00445790", "k1",
                 receive_timeout: 5_000
               )

      assert {:ok, _} = KYCCentral.Reports.data(client, "00445790", receive_timeout: 5_000)

      for index <- 0..2, do: assert(Stub.call(agent, index).receive_timeout == 5_000)
    end

    test "a client with a longer timeout keeps it for AI endpoints" do
      {client, agent} = Stub.client([Stub.json(%{})], receive_timeout: 300_000)

      assert {:ok, _} = KYCCentral.Analysis.company(client, "00445790")
      assert Stub.call(agent).receive_timeout == 300_000
    end

    test "rejects an invalid per-call :receive_timeout before any request" do
      {client, agent} = Stub.client([Stub.json(%{})])

      for bad <- [0, -1, 1.5, "10"] do
        assert {:error, %Error{kind: :invalid_argument}} =
                 KYCCentral.Analysis.company(client, "00445790", receive_timeout: bad)

        assert {:error, %Error{kind: :invalid_argument}} =
                 KYCCentral.Analysis.adverse_media_overview(client, "00445790",
                   receive_timeout: bad
                 )

        assert {:error, %Error{kind: :invalid_argument}} =
                 KYCCentral.Analysis.filing_extract(client, "00445790", "tx1",
                   receive_timeout: bad
                 )

        assert {:error, %Error{kind: :invalid_argument}} =
                 KYCCentral.Analysis.charge_registration(client, "00445790", "k1",
                   receive_timeout: bad
                 )

        assert {:error, %Error{kind: :invalid_argument}} =
                 KYCCentral.Reports.data(client, "00445790", receive_timeout: bad)
      end

      assert Stub.call_count(agent) == 0
    end
  end

  test "advanced search sends a string filter once" do
    {client, agent} = Stub.client([Stub.json(%{})])

    assert {:ok, _} =
             KYCCentral.Companies.advanced_search(client,
               company_name_includes: "tesco",
               company_status: "active",
               sic_codes: "62012"
             )

    assert Stub.query_values(agent, "company_status") == ["active"]
    assert Stub.query_values(agent, "sic_codes") == ["62012"]
    assert Stub.query_value(agent, "company_name_includes") == "tesco"
  end

  describe "charge registrations" do
    test "extract sends the trimmed charge key as a POST body" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Companies.extract_charge_registration(
                 client,
                 "00445790",
                 "  094462310004 "
               )

      assert Stub.call(agent).method == :post
      assert Stub.body(agent) == %{"charge_key" => "094462310004"}
    end

    test "the AI read sends the three-key body, omitting provider when not given" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Analysis.charge_registration(client, "00445790", " 094462310004 ")

      assert {:ok, _} =
               KYCCentral.Analysis.charge_registration(client, "00445790", "094462310004",
                 provider: "claude"
               )

      assert Stub.body(agent, 0) == %{
               "company_number" => "00445790",
               "charge_key" => "094462310004"
             }

      assert Stub.body(agent, 1) == %{
               "company_number" => "00445790",
               "charge_key" => "094462310004",
               "provider" => "claude"
             }
    end

    test "a blank charge key is rejected before any request" do
      {client, agent} = Stub.client([Stub.json(%{})])

      for blank <- ["", "   ", nil, 123] do
        assert {:error, %Error{kind: :invalid_argument, message: message}} =
                 KYCCentral.Companies.extract_charge_registration(client, "00445790", blank)

        assert message == "charge_key must be a non-empty string"

        assert {:error, %Error{kind: :invalid_argument, message: ^message}} =
                 KYCCentral.Analysis.charge_registration(client, "00445790", blank)
      end

      assert Stub.call_count(agent) == 0
    end
  end

  describe "reports" do
    test "sends only the company number when no options are given" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} = KYCCentral.Reports.data(client, "00445790")
      assert Stub.body(agent) == %{"company_number" => "00445790"}
    end

    test "joins lists with commas and passes strings through unchanged" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Reports.data(client, "00445790",
                 sections: ["assessment", "sanctions"],
                 rule_set_ids: "default,quick",
                 ai_provider: "claude",
                 context: %{"accepted_gaps" => ["sanctions"]}
               )

      assert Stub.body(agent) == %{
               "company_number" => "00445790",
               "sections" => "assessment,sanctions",
               "rule_set_ids" => "default,quick",
               "ai_provider" => "claude",
               "context" => %{"accepted_gaps" => ["sanctions"]}
             }
    end

    test "an empty list is treated as not given" do
      {client, agent} = Stub.client([Stub.json(%{})])

      assert {:ok, _} =
               KYCCentral.Reports.data(client, "00445790", sections: [], rule_set_ids: [])

      assert Stub.body(agent) == %{"company_number" => "00445790"}
    end

    test "a 503 with Retry-After is not retried and carries retry_after" do
      busy =
        {503, Jason.encode!(%{"detail" => "check unavailable"}),
         %{"content-type" => ["application/json"], "retry-after" => ["300"]}}

      {client, agent} = Stub.client([busy, Stub.json(%{})], max_retries: 2)

      assert {:error, %Error{kind: :service_unavailable, retry_after: 300.0}} =
               KYCCentral.Reports.data(client, "00445790")

      assert Stub.call_count(agent) == 1
    end
  end
end
