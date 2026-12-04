defmodule KYCCentral.Charity do
  @moduledoc """
  Charity Commission for England and Wales lookups.

  These can answer 503 "<Name> lookups are switched off." when the operator
  disables the registry.
  """

  import KYCCentral.Transport, only: [segment: 2]

  alias KYCCentral.{Error, Transport}

  @type result :: {:ok, map()} | {:error, Error.t()}

  @doc "Whether Charity Commission access is configured."
  @spec status(KYCCentral.t()) :: result()
  def status(client), do: Transport.request(client, :get, "/charity/status")

  @doc "Search registered charities by name."
  @spec search(KYCCentral.t(), String.t()) :: result()
  def search(client, q), do: Transport.request(client, :get, "/charity/search", params: [q: q])

  @doc """
  A charity's register entry.

  ## Options

    * `:suffix` — linked-charity suffix, an integer. Defaults to 0, the main
      charity.
  """
  @spec get(KYCCentral.t(), String.t(), keyword()) :: result()
  def get(client, registration_number, opts \\ []) do
    with {:ok, number} <- segment(registration_number, "registration_number") do
      Transport.request(client, :get, "/charity/charity/#{number}",
        params: [suffix: opts[:suffix]]
      )
    end
  end

  @doc "The charity's registered trustees."
  @spec trustees(KYCCentral.t(), String.t()) :: result()
  def trustees(client, registration_number) do
    with {:ok, number} <- segment(registration_number, "registration_number") do
      Transport.request(client, :get, "/charity/charity/#{number}/trustees")
    end
  end
end

defmodule KYCCentral.SectorRegistries do
  @moduledoc """
  Sector register lookups (gambling, HMRC money laundering supervision, SRA, CQC).
  """

  import KYCCentral.Transport, only: [segment: 2]

  alias KYCCentral.{Error, Transport}

  @registries ~w(gambling hmrc_mlr sra cqc)

  @doc "The registry names `variant_search/3` accepts."
  @spec registries() :: [String.t()]
  def registries, do: @registries

  @doc """
  Search a register under the company's other names, from the database copy only.

  `registry` is one of `"gambling"`, `"hmrc_mlr"`, `"sra"` or `"cqc"`; anything
  else returns an `:invalid_argument` error without a request. Matching is
  approximate, so treat a hit as a candidate for review. Available without an API
  key. Rate limit: 24 requests a minute per IP, 60 a minute per key.
  """
  @spec variant_search(KYCCentral.t(), String.t(), String.t()) ::
          {:ok, map()} | {:error, Error.t()}
  def variant_search(client, registry, company_number) do
    with :ok <- validate_registry(registry),
         {:ok, number} <- segment(company_number, "company_number") do
      Transport.request(client, :get, "/sector-registries/#{registry}/variant-search",
        params: [company_number: number]
      )
    end
  end

  defp validate_registry(registry) when registry in @registries, do: :ok

  defp validate_registry(registry) do
    {:error,
     Error.invalid_argument(
       "registry must be one of #{Enum.join(@registries, ", ")}, got #{inspect(registry)}"
     )}
  end
end

defmodule KYCCentral.Jurisdictions do
  @moduledoc """
  FATF high-risk and increased-monitoring jurisdiction reference data.

  Updated after each FATF plenary — roughly February, June and October.
  """

  alias KYCCentral.{Error, Transport}

  @doc "The current FATF black list and grey list."
  @spec list(KYCCentral.t()) :: {:ok, term()} | {:error, Error.t()}
  def list(client), do: Transport.request(client, :get, "/jurisdictions")

  @doc "Whether one country is FATF-listed, and on which list."
  @spec check(KYCCentral.t(), String.t()) :: {:ok, map()} | {:error, Error.t()}
  def check(client, country) do
    Transport.request(client, :get, "/jurisdictions/check", params: [country: country])
  end
end

defmodule KYCCentral.OffshoreJurisdictions do
  @moduledoc "Offshore and shell-company jurisdiction reference data."

  alias KYCCentral.{Error, Transport}

  @doc "Known offshore jurisdictions and the keywords used to detect them."
  @spec list(KYCCentral.t()) :: {:ok, term()} | {:error, Error.t()}
  def list(client), do: Transport.request(client, :get, "/offshore-jurisdictions")

  @doc "Whether a name or address indicates an offshore jurisdiction."
  @spec check(KYCCentral.t(), String.t()) :: {:ok, map()} | {:error, Error.t()}
  def check(client, name) do
    Transport.request(client, :get, "/offshore-jurisdictions/check", params: [name: name])
  end
end
