defmodule KYCCentral.Jobs do
  @moduledoc """
  Poll background jobs started by the API.

  You rarely need this directly — `KYCCentral.KYC.assess/3` polls for you.
  """

  import KYCCentral.Transport, only: [segment: 2]

  alias KYCCentral.{Error, Transport}

  @doc """
  Current state of a job: `%{"job_id" => ..., "status" => ..., "result" => ...}`.

  `status` is one of `"queued"`, `"running"`, `"done"` or `"error"`.

  A job can only be polled with the same key or account that started it; any other
  caller gets 404 "Job not found or expired".
  """
  @spec get(KYCCentral.t(), String.t()) :: {:ok, map()} | {:error, Error.t()}
  def get(client, job_id) do
    with {:ok, id} <- segment(job_id, "job_id") do
      Transport.request(client, :get, "/jobs/#{id}")
    end
  end
end

defmodule KYCCentral.RuleSets do
  @moduledoc "Discover the rule sets available to your key."

  alias KYCCentral.{Error, Transport}

  @doc "Every rule set you can run: built-ins plus your workspace sets."
  @spec list(KYCCentral.t()) :: {:ok, [map()]} | {:error, Error.t()}
  def list(client), do: Transport.request(client, :get, "/rule-sets")
end

defmodule KYCCentral.Rules do
  @moduledoc "Discover individual rules and the company fields they can test."

  alias KYCCentral.{Error, Transport}

  @doc "Every rule, with its code, severity and rationale."
  @spec list(KYCCentral.t()) :: {:ok, [map()]} | {:error, Error.t()}
  def list(client), do: Transport.request(client, :get, "/rules")

  @doc "Company data fields exposed to configurable rule conditions."
  @spec fields(KYCCentral.t()) :: {:ok, term()} | {:error, Error.t()}
  def fields(client), do: Transport.request(client, :get, "/rules/fields")
end

defmodule KYCCentral.KYC do
  @moduledoc """
  The risk assessment endpoint — the reason this API exists.

  `assess/3` runs a rule set against one company and returns every risk flag it
  raised, alongside the evidence each rule was evaluated against.

  ## Queued assessments

  A cold assessment fans out to a dozen upstream sources and can take longer than
  a sensible HTTP timeout, so the API may accept the request with `202 Accepted`
  and a job id instead of holding the connection open. When the assessment queue is
  at capacity an API-key caller gets 429 with `Retry-After` instead of a 202, which
  the client's retry policy covers. This module hides the queueing: it
  polls the job to completion and returns the finished
  `t:KYCCentral.Assessment.t/0` either way. Pass `wait: false` to get the raw
  envelope back and drive the polling yourself.
  """

  alias KYCCentral.{Assessment, Error, Transport}

  @default_poll_interval 2_000
  @default_poll_timeout 180_000

  @queued_statuses ~w(queued running)

  @doc """
  Assess one company against a rule set.

  Pass a company number, or `q: "name"` to assess the top search result — but
  prefer the number, so you always know which entity you screened.

  **Requires an API key** on every plan. Free-plan keys are capped at a fixed
  number of assessments per calendar month; exceeding it returns a
  `%KYCCentral.Error{kind: :rate_limit}`. Cached results and failed runs do not
  consume quota.

  ## Options

    * `:q` — company name to search instead of passing a number. Mutually
      exclusive with `company_number`.
    * `:rule_set_id` — rule set slug. Defaults to the API's `"default"` set;
      see `KYCCentral.RuleSets.list/1`.
    * `:rule_code` — run a single rule instead of a whole set, e.g.
      `"ACCOUNTS_OVERDUE"`. Overrides `:rule_set_id`.
    * `:fresh` — skip the result cache and run the assessment again. Sent only when
      `true`. Rate limits apply as usual, and on the free plan it uses one of the
      month's assessments once it completes. Without it, a cached result is returned
      with `:cached` true and its original `:checked_at`.
    * `:sector_registries` — sector registries to check, one of `"fca"`, `"gambling"`,
      `"hmrc_mlr"`, `"sra"`, `"cqc"` (passed through, not validated here). Only
      listed registries are checked. Without any, the FCA register is checked only
      when `:confirmed_fca_frn` is given. Sent as repeated `sector_registry` keys.
    * `:listed_overseas_entities` — linked overseas entities (OE numbers) the caller
      has marked as listed. Overrides the GLEIF check. Sent as repeated
      `listed_overseas_entity` keys.
    * `:not_listed_overseas_entities` — linked overseas entities (OE numbers) marked
      as NOT listed, overriding the GLEIF check. Sent as repeated
      `not_listed_overseas_entity` keys.
    * `:confirmed_overseas_entity_links` — analyst-confirmed links between an
      overseas corporate party and its Register of Overseas Entities registration,
      each formatted `"<party name>||<OE number>"`. Sent as repeated
      `confirmed_overseas_entity_link` keys.
    * `:dismissed_overseas_entity_links` — overseas-entity candidates the caller has
      rejected, in the same format. A dismissed candidate is never linked
      automatically. Sent as repeated `dismissed_overseas_entity_link` keys.
    * `:purpose`, `:purpose_text` — why individuals are being screened, one of
      `KYCCentral.purposes/0`. Without one the account's default applies; `"other"`
      needs `:purpose_text` (300 characters at most). A bad value gets a 422 with
      code `invalid_purpose`.
    * `:confirmed_media_urls` — adverse-media article keys (or legacy article URLs)
      an analyst has reviewed and confirmed as genuine. Recorded and passed to the AI analysis.
      Does not change severity: adverse-media flags always stay at low-severity
      `ADVERSE_MEDIA_UNCONFIRMED`.
    * `:dismissed_media_urls` — adverse-media article keys (or legacy article URLs)
      an analyst has confirmed as not relevant. Drops `ADVERSE_MEDIA_UNCONFIRMED` for those
      articles.
    * `:confirmed_leak_ids` — ICIJ Offshore Leaks match ids an analyst has
      confirmed as genuine. Raises `OFFSHORE_LEAKS_HIT` for those matches in
      place of the low-severity `OFFSHORE_LEAKS_UNCONFIRMED`.
    * `:dismissed_leak_ids` — ICIJ Offshore Leaks match ids an analyst has
      confirmed as not relevant. Drops the Offshore Leaks flag for those matches.
    * `:confirmed_psc_shareholder_links` — analyst-confirmed identity links, each
      formatted `"<psc name>||<shareholder name>"`.
    * `:confirmed_officer_company_links` — analyst-confirmed links between a
      corporate officer and the registered company it is, each formatted
      `"<officer name>||<company number>"`.
      `KYCCentral.Companies.officer_company_matches/2` suggests candidates.
    * `:confirmed_fca_frn` — an analyst-confirmed FCA firm reference number (FRN)
      for this company. At most 10 characters. Ignored when `:sector_registries` is
      given without `"fca"`.
    * `:fca_not_applicable` — do not check the FCA register. Wins over
      `:confirmed_fca_frn` when both are set; ignored when `:sector_registries`
      includes `"fca"`. Sent only when `true`.

  **FCA is no longer checked by default.** It needs `:confirmed_fca_frn` or `"fca"` in
  `:sector_registries`. The FCA results come back in the assessment's `fca_summary`.

  ## Polling options

    * `:wait` — poll a queued assessment to completion. Defaults to `true`.
    * `:poll_interval` — milliseconds between polls; a positive integer. Defaults to
      `#{@default_poll_interval}`.
    * `:poll_timeout` — give up waiting after this many milliseconds; a positive
      integer. Defaults to `#{@default_poll_timeout}`.

  ## Examples

      {:ok, assessment} = KYCCentral.KYC.assess(client, "00445790")
      {:ok, assessment} = KYCCentral.KYC.assess(client, q: "tesco plc")
      {:ok, assessment} = KYCCentral.KYC.assess(client, "00445790", rule_set_id: "quick")
  """
  @spec assess(KYCCentral.t(), String.t() | keyword(), keyword()) ::
          {:ok, Assessment.t() | map()} | {:error, Error.t()}
  def assess(client, company_number_or_opts, opts \\ [])

  def assess(client, opts, []) when is_list(opts) do
    do_assess(client, nil, opts)
  end

  def assess(client, company_number, opts) when is_binary(company_number) do
    do_assess(client, company_number, opts)
  end

  defp do_assess(client, company_number, opts) do
    with :ok <- validate_selector(company_number, opts[:q]),
         :ok <- validate_polling(opts),
         {:ok, payload} <- request_assessment(client, company_number, opts) do
      cond do
        not queued?(payload) -> {:ok, Assessment.from_map(payload)}
        opts[:wait] == false -> {:ok, payload}
        true -> await_job(client, to_string(payload["job_id"]), opts)
      end
    end
  end

  # A zero or negative interval would poll the jobs endpoint in a tight loop.
  defp validate_polling(opts) do
    Enum.find_value([:poll_interval, :poll_timeout], :ok, fn key ->
      case Keyword.fetch(opts, key) do
        {:ok, value} when not (is_integer(value) and value > 0) ->
          {:error, Error.invalid_argument("#{inspect(key)} must be a positive integer")}

        _ ->
          nil
      end
    end)
  end

  defp validate_selector(number, q) when is_binary(number) do
    if String.trim(number) == "" do
      validate_selector(nil, q)
    else
      validate_selector_pair(number, q)
    end
  end

  defp validate_selector(number, q), do: validate_selector_pair(number, q)

  defp validate_selector_pair(nil, nil) do
    {:error, Error.invalid_argument("Provide either a company number or :q.")}
  end

  defp validate_selector_pair(number, q) when is_binary(number) and is_binary(q) do
    {:error, Error.invalid_argument("Provide either a company number or :q, not both.")}
  end

  defp validate_selector_pair(_number, _q), do: :ok

  defp request_assessment(client, company_number, opts) do
    params = [
      company_number: company_number,
      q: opts[:q],
      rule_set_id: opts[:rule_set_id],
      rule_code: opts[:rule_code],
      confirmed_media_url: opts[:confirmed_media_urls],
      dismissed_media_url: opts[:dismissed_media_urls],
      confirmed_leak_id: opts[:confirmed_leak_ids],
      dismissed_leak_id: opts[:dismissed_leak_ids],
      confirmed_psc_shareholder_link: opts[:confirmed_psc_shareholder_links],
      confirmed_officer_company_link: opts[:confirmed_officer_company_links],
      confirmed_fca_frn: opts[:confirmed_fca_frn],
      fca_not_applicable: if(opts[:fca_not_applicable] == true, do: true),
      fresh: if(opts[:fresh] == true, do: true),
      sector_registry: opts[:sector_registries],
      listed_overseas_entity: opts[:listed_overseas_entities],
      not_listed_overseas_entity: opts[:not_listed_overseas_entities],
      confirmed_overseas_entity_link: opts[:confirmed_overseas_entity_links],
      dismissed_overseas_entity_link: opts[:dismissed_overseas_entity_links],
      purpose: opts[:purpose],
      purpose_text: opts[:purpose_text]
    ]

    Transport.request(client, :get, "/kyc/assess", params: params)
  end

  # The API answers a queued assessment with a job envelope rather than a result.
  defp queued?(payload) when is_map(payload) do
    Map.has_key?(payload, "job_id") and not Map.has_key?(payload, "company_number")
  end

  defp queued?(_), do: false

  defp await_job(client, job_id, opts) do
    interval = Keyword.get(opts, :poll_interval, @default_poll_interval)
    timeout = Keyword.get(opts, :poll_timeout, @default_poll_timeout)
    deadline = System.monotonic_time(:millisecond) + timeout

    poll(client, job_id, interval, timeout, deadline)
  end

  defp poll(client, job_id, interval, timeout, deadline) do
    with {:ok, state} <- KYCCentral.Jobs.get(client, job_id),
         :pending <- job_outcome(state, job_id) do
      wait_and_retry(client, job_id, interval, timeout, deadline)
    else
      {:ok, result} -> {:ok, Assessment.from_map(result)}
      {:error, _reason} = error -> error
    end
  end

  defp wait_and_retry(client, job_id, interval, timeout, deadline) do
    if System.monotonic_time(:millisecond) + interval > deadline do
      {:error,
       %Error{
         kind: :job_timeout,
         job_id: job_id,
         message:
           "Assessment job #{job_id} did not finish within #{timeout}ms. It may still " <>
             "complete — re-running the same request will return the cached result once it does."
       }}
    else
      Process.sleep(interval)
      poll(client, job_id, interval, timeout, deadline)
    end
  end

  defp job_outcome(%{"status" => status}, _job_id) when status in @queued_statuses, do: :pending

  defp job_outcome(%{"status" => "done", "result" => result}, _job_id) when is_map(result) do
    {:ok, result}
  end

  defp job_outcome(%{"status" => "done"}, job_id) do
    {:error,
     %Error{
       kind: :job_failed,
       job_id: job_id,
       message: "The assessment finished but its result was no longer available — please re-run."
     }}
  end

  defp job_outcome(%{"status" => "error"} = state, job_id) do
    {:error,
     %Error{
       kind: :job_failed,
       job_id: job_id,
       message: state["error"] || "The assessment job failed."
     }}
  end

  defp job_outcome(state, job_id) do
    {:error,
     %Error{
       kind: :job_failed,
       job_id: job_id,
       message: "Unexpected job status #{inspect(Map.get(state, "status"))}."
     }}
  end
end
