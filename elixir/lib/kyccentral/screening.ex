defmodule KYCCentral.Sanctions do
  @moduledoc """
  Screen names against OFAC, the UN Security Council, the UK Sanctions List and
  the EU Financial Sanctions Files.

  Matching is approximate — these lists carry transliterated names, aliases and
  date-of-birth ranges — so treat every hit as a candidate for human review
  rather than a confirmed match.
  """

  import KYCCentral.Transport, only: [names_body: 2, segment: 2]

  alias KYCCentral.{Error, Transport}

  @typedoc "Maximum names per batch, as declared in the API schema."
  @type result :: {:ok, map()} | {:error, Error.t()}

  @max_names 500

  @doc "Maximum number of names accepted by `screen_names/3`."
  @spec max_names() :: pos_integer()
  def max_names, do: @max_names

  @doc "Whether the screening dataset is loaded and ready."
  @spec status(KYCCentral.t()) :: result()
  def status(client), do: Transport.request(client, :get, "/sanctions/status")

  @doc "Provenance of the loaded lists: sources, publication dates, record counts."
  @spec meta(KYCCentral.t()) :: result()
  def meta(client), do: Transport.request(client, :get, "/sanctions/meta")

  @doc """
  Screen a single name.

  ## Options

    * `:threshold` — fuzzy-match threshold, an integer from 1 to 100. Overrides
      the server default; lower values return more, weaker candidates.
    * `:vector_threshold` — vector-similarity threshold, from 0.0 to 1.0.
      Overrides the server default.
    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.

  **Requires an API key.** A name under 3 letters, or one made only of generic
  words, gets a 422. The response reports `people_excluded` and
  `people_excluded_reason` when people screening is switched off for the account.
  """
  @spec screen(KYCCentral.t(), String.t(), keyword()) :: result()
  def screen(client, name, opts \\ []) do
    params = [
      name: name,
      threshold: opts[:threshold],
      vector_threshold: opts[:vector_threshold],
      company_number: opts[:company_number],
      purpose: opts[:purpose],
      purpose_text: opts[:purpose_text]
    ]

    Transport.request(client, :get, "/sanctions/screen", params: params)
  end

  @doc """
  Screen up to #{@max_names} names in one request.

  Far cheaper than a loop over `screen/3`: one request against your rate limit
  instead of one per name. **Requires an API key.** `:company_number`, `:purpose`
  and `:purpose_text` are sent as query parameters, not in the body.

  ## Options

    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.

  When people screening is switched off for the account this can answer 403 with
  `%{"detail" => %{"code" => "people_screening_off", ...}}` on the error's `:body`.
  """
  @spec screen_names(KYCCentral.t(), [String.t()], keyword()) :: result()
  def screen_names(client, names, opts \\ []) do
    with {:ok, body} <- names_body(names, @max_names) do
      Transport.request(client, :post, "/sanctions/screen-names",
        body: body,
        params: context_params(opts)
      )
    end
  end

  @doc """
  Screen a company against the sanctions lists as an assessment does: its current
  and previous names, and the officers, PSCs, charge holders and overseas owners
  the caller's declaration covers. **Requires an API key.**

  Matching is approximate; every hit is a candidate for review. The response groups
  results as `company`, `officers`, `pscs`, `charge_holders` and `overseas_owners`,
  plus `people_not_screened` (an integer): the number of people left out. A
  non-zero count means those people were not screened, so the result is not a
  clean result for them.

  ## Options

    * `:purpose` — why the lookup is being run, e.g. `"cdd_onboarding"`. Without one
      the account's default applies. `"other"` needs `:purpose_text` (300
      characters at most). An invalid value gets a 422 with code `invalid_purpose`.
    * `:purpose_text`
  """
  @spec screen_company(KYCCentral.t(), String.t(), keyword()) :: result()
  def screen_company(client, company_number, opts \\ []) do
    with {:ok, number} <- segment(company_number, "company_number") do
      params = [
        company_number: number,
        purpose: opts[:purpose],
        purpose_text: opts[:purpose_text]
      ]

      Transport.request(client, :get, "/sanctions/screen-company", params: params)
    end
  end

  @doc """
  Browse the underlying sanctions entities.

  ## Options

    * `:search` — substring filter on entity name.
    * `:entity_type` — e.g. `"person"` or `"organization"`.
    * `:sanctioned` — filter to currently-designated entities.
    * `:dataset` — restrict to one source list, e.g. `"gb_fcdo_sanctions"`.
    * `:page`, `:page_size`
    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.

  **Requires an API key.** The response reports `people_excluded` and
  `people_excluded_reason` when people screening is switched off for the account.
  """
  @spec entities(KYCCentral.t(), keyword()) :: result()
  def entities(client, opts \\ []) do
    params = [
      search: opts[:search],
      entity_type: opts[:entity_type],
      sanctioned: opts[:sanctioned],
      dataset: opts[:dataset],
      page: opts[:page],
      page_size: opts[:page_size]
    ]

    Transport.request(client, :get, "/sanctions/entities", params: params ++ context_params(opts))
  end

  defp context_params(opts) do
    [
      company_number: opts[:company_number],
      purpose: opts[:purpose],
      purpose_text: opts[:purpose_text]
    ]
  end
end

defmodule KYCCentral.News do
  @moduledoc """
  Adverse media search. **Requires an active Professional subscription.**

  Name matching against news results is noisy by nature, so a hit here is a lead
  to review, not a finding. In an assessment these only raise a low-severity
  `ADVERSE_MEDIA_UNCONFIRMED` flag until an analyst confirms the article.

  Result articles no longer carry `snippet` or `description`, and gain `age_band` and
  `name_match_in`. `search_names/3` can answer 403 `people_screening_off` when
  person screening is switched off for the account.
  """

  import KYCCentral.Transport, only: [names_body: 2, segment: 2]

  alias KYCCentral.{Error, Transport}

  @type result :: {:ok, map()} | {:error, Error.t()}

  @entity_groups ["company", "people"]

  @doc """
  Search adverse media for a batch of names.

  The per-request cap is set server-side and can be tuned by the operator, so a
  large batch may be rejected with a 422 rather than client-side.

  `:company_number`, `:purpose` and `:purpose_text` are sent as query parameters,
  not in the body. Person screening can be switched off for the account, in which
  case this answers 403 with `%{"detail" => %{"code" => "people_screening_off", ...}}`
  on the error's `:body`.

  ## Options

    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.
  """
  @spec search_names(KYCCentral.t(), [String.t()], keyword()) :: result()
  def search_names(client, names, opts \\ []) do
    with {:ok, body} <- names_body(names, nil) do
      Transport.request(client, :post, "/news/search-names",
        body: body,
        params: context_params(opts)
      )
    end
  end

  @doc """
  Search adverse media for entities that each have several known names.

  Each entity is `%{key: "...", names: ["...", ...]}`. The key is yours to
  choose and is echoed back on the results, so use it to join hits onto your own
  records. An entity may also carry `:group` (`"company"` or `"people"`; anything
  else is an `:invalid_argument` error) and `:sources`, a list of
  `%{label: "...", detail: "..."}` maps (`detail` optional) passed through as given.
  `screen_entities/3` returns entities in this shape. `group` and `sources` are sent
  only when present.

  With `:wait_seconds` the response has a `status` of `"done"` or `"pending"`. When
  pending it also has a `search_id`, the partial `results` and the `pending_keys`
  still running; finish it with `search_entities_result/2`.

  `:company_number`, `:purpose` and `:purpose_text` are sent as query parameters.

  ## Options

    * `:wait_seconds` — answer after at most this many seconds, from 1 to 30 (sent in
      the body). Anything else is an `:invalid_argument` error.
    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.
  """
  @spec search_entities(KYCCentral.t(), [map()], keyword()) :: result()
  def search_entities(client, entities, opts \\ []) do
    with {:ok, body} <- entities_body(entities),
         {:ok, body} <- put_wait_seconds(body, opts[:wait_seconds]) do
      Transport.request(client, :post, "/news/search-entities",
        body: body,
        params: context_params(opts)
      )
    end
  end

  @doc """
  Search adverse media for a company and its officers and PSCs.

  ## Options

    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.
  """
  @spec screen_company(KYCCentral.t(), String.t(), keyword()) :: result()
  def screen_company(client, company_number, opts \\ []) do
    with {:ok, number} <- segment(company_number, "company_number") do
      params = [
        company_number: number,
        purpose: opts[:purpose],
        purpose_text: opts[:purpose_text]
      ]

      Transport.request(client, :get, "/news/screen-company", params: params)
    end
  end

  @doc """
  The entities an adverse media search for this company covers: its current and
  previous names, active officers, PSCs and extracted outstanding charge holders,
  each with the alias names searched together and the list (`"company"` or
  `"people"`) it belongs to, plus source tags.

  Searches nothing and uses no quota. Pass the returned entities to
  `search_entities/2`. People in roles the caller's declaration does not cover are
  left out and counted in `people_not_screened`, so the entity list is not a
  complete list of the company's people. **Requires a Professional subscription.**

  ## Options

    * `:confirmed_overseas_entity_links` — analyst-confirmed links between an overseas
      corporate party and its Register of Overseas Entities registration, each
      formatted `"<party name>||<OE number>"`. The linked entity's beneficial owners
      are searched too. Sent as repeated `confirmed_overseas_entity_link` keys.
    * `:dismissed_overseas_entity_links` — overseas-entity candidates the caller has
      rejected, in the same format. Sent as repeated `dismissed_overseas_entity_link`
      keys.
    * `:purpose`, `:purpose_text` — see `KYCCentral.Sanctions.screen_company/3`.
  """
  @spec screen_entities(KYCCentral.t(), String.t(), keyword()) :: result()
  def screen_entities(client, company_number, opts \\ []) do
    with {:ok, number} <- segment(company_number, "company_number") do
      params = [
        company_number: number,
        confirmed_overseas_entity_link: opts[:confirmed_overseas_entity_links],
        dismissed_overseas_entity_link: opts[:dismissed_overseas_entity_links],
        purpose: opts[:purpose],
        purpose_text: opts[:purpose_text]
      ]

      Transport.request(client, :get, "/news/screen-entities", params: params)
    end
  end

  @doc """
  Progress of a `search_entities/3` call that answered `pending`: the entries
  finished so far, or the final body once `status` is `done` (`failed` if the
  search broke). A 404 means an unknown or expired id, or one that belongs to
  another user. Uses no quota.
  """
  @spec search_entities_result(KYCCentral.t(), String.t()) :: result()
  def search_entities_result(client, search_id) do
    with {:ok, id} <- segment(search_id, "search_id") do
      Transport.request(client, :get, "/news/search-entities/#{id}")
    end
  end

  @max_resolved_links 200

  @doc """
  The destinations already known for unresolved Google goto links an earlier
  search returned, as `%{goto_url => %{"url" => ..., "source" => ...}}`.

  Reads only what is already known (the cache): it never runs a search and uses no
  quota. Links with no known destination, and URLs that are not goto links, are
  left out. Needs a signed-in key. `urls` must hold between 1 and
  #{@max_resolved_links} entries, otherwise an `:invalid_argument` error is
  returned and no request is made.
  """
  @spec resolved_links(KYCCentral.t(), [String.t()]) :: result()
  def resolved_links(client, urls) when is_list(urls) do
    cond do
      urls == [] ->
        {:error, Error.invalid_argument("urls must contain at least one entry")}

      length(urls) > @max_resolved_links ->
        {:error,
         Error.invalid_argument(
           "urls accepts at most #{@max_resolved_links} entries, got #{length(urls)}"
         )}

      true ->
        Transport.request(client, :post, "/news/resolved-links", body: %{"urls" => urls})
    end
  end

  def resolved_links(_client, _urls) do
    {:error, Error.invalid_argument("urls must be a list of strings")}
  end

  defp put_wait_seconds(body, nil), do: {:ok, body}

  defp put_wait_seconds(body, seconds)
       when is_number(seconds) and seconds >= 1 and seconds <= 30 do
    {:ok, Map.put(body, "wait_seconds", seconds)}
  end

  defp put_wait_seconds(_body, other) do
    {:error,
     Error.invalid_argument(":wait_seconds must be a number from 1 to 30, got #{inspect(other)}")}
  end

  defp put_present(map, _key, nil), do: map
  defp put_present(map, key, value), do: Map.put(map, key, value)

  defp context_params(opts) do
    [
      company_number: opts[:company_number],
      purpose: opts[:purpose],
      purpose_text: opts[:purpose_text]
    ]
  end

  defp entities_body([]) do
    {:error, Error.invalid_argument("entities must contain at least one entry")}
  end

  defp entities_body(entities) when is_list(entities) do
    Enum.reduce_while(entities, {:ok, []}, fn entity, {:ok, acc} ->
      key = entity |> fetch(:key) |> to_string() |> String.trim()

      names =
        entity
        |> fetch(:names)
        |> List.wrap()
        |> Enum.map(&(&1 |> to_string() |> String.trim()))
        |> Enum.reject(&(&1 == ""))

      group = fetch(entity, :group)

      cond do
        key == "" ->
          {:halt, {:error, Error.invalid_argument("each entity needs a non-empty :key")}}

        names == [] ->
          {:halt,
           {:error, Error.invalid_argument("entity #{inspect(key)} needs at least one name")}}

        not is_nil(group) and group not in @entity_groups ->
          {:halt,
           {:error,
            Error.invalid_argument(
              "entity #{inspect(key)}: :group must be one of #{Enum.join(@entity_groups, ", ")}, " <>
                "got #{inspect(group)}"
            )}}

        true ->
          built =
            %{"key" => key, "names" => names}
            |> put_present("group", group)
            |> put_present("sources", fetch(entity, :sources))

          {:cont, {:ok, [built | acc]}}
      end
    end)
    |> case do
      {:ok, built} -> {:ok, %{"entities" => Enum.reverse(built)}}
      {:error, _} = error -> error
    end
  end

  # Accepts atom- or string-keyed entity maps, since callers building them from
  # decoded JSON will have string keys.
  defp fetch(entity, key) when is_map(entity) do
    Map.get(entity, key) || Map.get(entity, to_string(key))
  end

  defp fetch(_entity, _key), do: nil
end

defmodule KYCCentral.OffshoreLeaks do
  @moduledoc """
  Screen against the ICIJ Offshore Leaks database.

  Covers the Panama, Paradise and Pandora Papers plus the Offshore Leaks and
  Bahamas Leaks datasets. As with adverse media, matches are name-based and
  unconfirmed hits only raise a low-severity flag in an assessment.
  """

  import KYCCentral.Transport, only: [names_body: 2, segment: 2]

  alias KYCCentral.{Error, Transport}

  @type result :: {:ok, map()} | {:error, Error.t()}

  @max_names 500

  @doc "Maximum number of names accepted by `screen_names/2`."
  @spec max_names() :: pos_integer()
  def max_names, do: @max_names

  @doc "Whether the Offshore Leaks dataset is available."
  @spec status(KYCCentral.t()) :: result()
  def status(client), do: Transport.request(client, :get, "/offshore-leaks/status")

  @doc """
  Screen up to #{@max_names} names against the leaks datasets. **Requires an API key.**

  `:company_number`, `:purpose` and `:purpose_text` are sent as query parameters,
  not in the body. Person screening can be switched off for the account, in which
  case this answers 403 with `%{"detail" => %{"code" => "people_screening_off", ...}}`
  on the error's `:body`.

  ## Options

    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.
  """
  @spec screen_names(KYCCentral.t(), [String.t()], keyword()) :: result()
  def screen_names(client, names, opts \\ []) do
    with {:ok, body} <- names_body(names, @max_names) do
      Transport.request(client, :post, "/offshore-leaks/screen-names",
        body: body,
        params: context_params(opts)
      )
    end
  end

  @doc """
  Screen a company and its officers and PSCs against the leaks datasets.
  **Requires an API key.**

  ## Options

    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.
  """
  @spec screen_company(KYCCentral.t(), String.t(), keyword()) :: result()
  def screen_company(client, company_number, opts \\ []) do
    with {:ok, number} <- segment(company_number, "company_number") do
      params = [
        company_number: number,
        purpose: opts[:purpose],
        purpose_text: opts[:purpose_text]
      ]

      Transport.request(client, :get, "/offshore-leaks/screen-company", params: params)
    end
  end

  @doc """
  Fetch one leaks node — an entity, officer, intermediary or address.

  ## Options

    * `:name` — expected name, used to disambiguate when the id is ambiguous.
    * `:node_type` — expected node type, used the same way.
    * `:company_number` — the company the lookup is about.
    * `:purpose` — why individuals are being screened, one of `KYCCentral.purposes/0`.
      Without one the account's default applies; `"other"` needs `:purpose_text`
      (300 characters at most). Not validated client-side: a bad value gets a 422
      with code `invalid_purpose`.
    * `:purpose_text` — your own words when the purpose is `"other"`.

  **Requires an API key.** Person screening can be switched off for the account, in
  which case this answers 403 with `%{"detail" => %{"code" => "people_screening_off",
  ...}}` on the error's `:body`.
  """
  @spec node(KYCCentral.t(), String.t(), keyword()) :: result()
  def node(client, node_id, opts \\ []) do
    with {:ok, id} <- segment(node_id, "node_id") do
      params = [name: opts[:name], node_type: opts[:node_type]] ++ context_params(opts)
      Transport.request(client, :get, "/offshore-leaks/node/#{id}", params: params)
    end
  end

  defp context_params(opts) do
    [
      company_number: opts[:company_number],
      purpose: opts[:purpose],
      purpose_text: opts[:purpose_text]
    ]
  end
end

defmodule KYCCentral.GLEIF do
  @moduledoc "Global LEI Foundation lookups — legal entity identifiers and parent chains."

  import KYCCentral.Transport, only: [segment: 2]

  alias KYCCentral.{Error, Transport}

  @doc "The company's LEI record and its direct and ultimate parents."
  @spec company(KYCCentral.t(), String.t()) :: {:ok, map()} | {:error, Error.t()}
  def company(client, company_number) do
    with {:ok, number} <- segment(company_number, "company_number") do
      Transport.request(client, :get, "/gleif/company", params: [company_number: number])
    end
  end
end
