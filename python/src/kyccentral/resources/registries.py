"""Sector registries and jurisdiction reference data."""

from __future__ import annotations

from typing import Any

from .._transport import AsyncResource, SyncResource, _seg

__all__ = [
    "AsyncCharity",
    "AsyncJurisdictions",
    "AsyncOffshoreJurisdictions",
    "AsyncSectorRegistries",
    "Charity",
    "Jurisdictions",
    "OffshoreJurisdictions",
    "SectorRegistries",
]

JSON = dict[str, Any]

#: Registers :meth:`SectorRegistries.variant_search` can search.
SECTOR_REGISTRIES = ("gambling", "hmrc_mlr", "sra", "cqc")


def _variant_search(registry: str, company_number: str) -> tuple[str, JSON]:
    """Validate the arguments and build the path and query for a variant search."""
    if registry not in SECTOR_REGISTRIES:
        raise ValueError(f"registry must be one of {SECTOR_REGISTRIES}, got {registry!r}")
    return (
        f"/sector-registries/{_seg(registry, 'registry')}/variant-search",
        {"company_number": _seg(company_number, "company_number")},
    )


class Charity(SyncResource):
    """Charity Commission for England and Wales lookups.

    Any call can answer 503 "<Name> lookups are switched off." when the operator
    disables the registry.
    """

    def status(self) -> JSON:
        """Whether Charity Commission access is configured."""
        return self._get("/charity/status")

    def search(self, q: str) -> JSON:
        """Search registered charities by name."""
        return self._get("/charity/search", params={"q": q})

    def get(self, registration_number: str, *, suffix: int | None = None) -> JSON:
        """A charity's register entry.

        Args:
            registration_number: Charity registration number.
            suffix: Linked-charity suffix, an integer. Defaults to 0, the main
                charity.
        """
        return self._get(
            f"/charity/charity/{_seg(registration_number, 'registration_number')}",
            params={"suffix": suffix},
        )

    def trustees(self, registration_number: str) -> JSON:
        """The charity's registered trustees."""
        return self._get(
            f"/charity/charity/{_seg(registration_number, 'registration_number')}/trustees"
        )


class AsyncCharity(AsyncResource):
    """Awaitable mirror of :class:`Charity`."""

    async def status(self) -> JSON:
        """Whether Charity Commission access is configured."""
        return await self._get("/charity/status")

    async def search(self, q: str) -> JSON:
        """Search registered charities by name."""
        return await self._get("/charity/search", params={"q": q})

    async def get(self, registration_number: str, *, suffix: int | None = None) -> JSON:
        """A charity's register entry."""
        return await self._get(
            f"/charity/charity/{_seg(registration_number, 'registration_number')}",
            params={"suffix": suffix},
        )

    async def trustees(self, registration_number: str) -> JSON:
        """The charity's registered trustees."""
        return await self._get(
            f"/charity/charity/{_seg(registration_number, 'registration_number')}/trustees"
        )


class SectorRegistries(SyncResource):
    """Sector registers searched under a company's other names.

    Reads the database copy of each register only. A match is a name match, so
    treat it as a lead to confirm against the register itself, not a finding.
    """

    def variant_search(self, registry: str, company_number: str) -> JSON:
        """Search one register under the company's other names.

        Available without an API key. Rate limited to 24 requests a minute per IP
        and 60 a minute per key.

        Args:
            registry: One of ``"gambling"``, ``"hmrc_mlr"``, ``"sra"`` or ``"cqc"``.
            company_number: Companies House number of the company whose other
                names are searched.

        Raises:
            ValueError: ``registry`` is not one of the four supported registers,
                or ``company_number`` is blank.
        """
        path, params = _variant_search(registry, company_number)
        return self._get(path, params=params)


class AsyncSectorRegistries(AsyncResource):
    """Awaitable mirror of :class:`SectorRegistries`."""

    async def variant_search(self, registry: str, company_number: str) -> JSON:
        """Search one register under the company's other names."""
        path, params = _variant_search(registry, company_number)
        return await self._get(path, params=params)


class Jurisdictions(SyncResource):
    """FATF high-risk and increased-monitoring jurisdiction reference data.

    Updated after each FATF plenary (roughly February, June and October).
    """

    def list(self) -> Any:
        """The current FATF black list and grey list."""
        return self._get("/jurisdictions")

    def check(self, country: str) -> JSON:
        """Whether one country is FATF-listed, and on which list."""
        return self._get("/jurisdictions/check", params={"country": country})


class AsyncJurisdictions(AsyncResource):
    """Awaitable mirror of :class:`Jurisdictions`."""

    async def list(self) -> Any:
        """The current FATF black list and grey list."""
        return await self._get("/jurisdictions")

    async def check(self, country: str) -> JSON:
        """Whether one country is FATF-listed, and on which list."""
        return await self._get("/jurisdictions/check", params={"country": country})


class OffshoreJurisdictions(SyncResource):
    """Offshore and shell-company jurisdiction reference data."""

    def list(self) -> Any:
        """Known offshore jurisdictions and the keywords used to detect them."""
        return self._get("/offshore-jurisdictions")

    def check(self, name: str) -> JSON:
        """Whether a name or address indicates an offshore jurisdiction."""
        return self._get("/offshore-jurisdictions/check", params={"name": name})


class AsyncOffshoreJurisdictions(AsyncResource):
    """Awaitable mirror of :class:`OffshoreJurisdictions`."""

    async def list(self) -> Any:
        """Known offshore jurisdictions and their detection keywords."""
        return await self._get("/offshore-jurisdictions")

    async def check(self, name: str) -> JSON:
        """Whether a name or address indicates an offshore jurisdiction."""
        return await self._get("/offshore-jurisdictions/check", params={"name": name})
