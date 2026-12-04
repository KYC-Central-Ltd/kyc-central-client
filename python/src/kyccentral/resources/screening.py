"""Screening sources: sanctions, adverse media, offshore leaks and GLEIF."""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from .._transport import (
    AsyncResource,
    SyncResource,
    _names_body,
    _overseas_link_params,
    _purpose_params,
    _seg,
)

__all__ = [
    "AsyncGleif",
    "AsyncNews",
    "AsyncOffshoreLeaks",
    "AsyncSanctions",
    "Gleif",
    "News",
    "OffshoreLeaks",
    "Sanctions",
]

JSON = dict[str, Any]

#: Declared in the API schema for the batch sanctions and offshore-leaks endpoints.
MAX_SCREEN_NAMES = 500

#: Declared in the API schema for ``news.resolved_links``.
MAX_RESOLVED_LINKS = 200


def _resolved_links_body(urls: Sequence[str]) -> JSON:
    """Validate the ``{"urls": [...]}`` body for ``news.resolved_links``."""
    url_list = list(urls)
    if not url_list:
        raise ValueError("urls must contain at least one entry")
    if len(url_list) > MAX_RESOLVED_LINKS:
        raise ValueError(f"urls accepts at most {MAX_RESOLVED_LINKS} entries, got {len(url_list)}")
    return {"urls": url_list}


def _entities_body(entities: Iterable[Mapping[str, Any]]) -> JSON:
    """Validate the ``{"entities": [{"key", "names"}]}`` body shape."""
    payload: list[JSON] = []
    for entity in entities:
        key = str(entity.get("key", "")).strip()
        names = [str(n).strip() for n in entity.get("names", []) if str(n).strip()]
        if not key:
            raise ValueError("each entity needs a non-empty 'key'")
        if not names:
            raise ValueError(f"entity {key!r} needs at least one name")
        payload.append({"key": key, "names": names})
    if not payload:
        raise ValueError("entities must contain at least one entry")
    return {"entities": payload}


def _entities_params(
    search: str | None,
    entity_type: str | None,
    sanctioned: bool | None,
    dataset: str | None,
    page: int | None,
    page_size: int | None,
) -> JSON:
    return {
        "search": search,
        "entity_type": entity_type,
        "sanctioned": sanctioned,
        "dataset": dataset,
        "page": page,
        "page_size": page_size,
    }


class Sanctions(SyncResource):
    """Screen names against OFAC, the UN Security Council, the UK Sanctions List and the EU FSF.

    Matching is approximate — these lists carry transliterated names, aliases and
    date-of-birth ranges — so treat every hit as a candidate for human review
    rather than a confirmed match.
    """

    def status(self) -> JSON:
        """Whether the screening dataset is loaded and ready."""
        return self._get("/sanctions/status")

    def meta(self) -> JSON:
        """Provenance of the loaded lists: sources, publication dates, record counts."""
        return self._get("/sanctions/meta")

    def screen(
        self,
        name: str,
        *,
        threshold: int | None = None,
        vector_threshold: float | None = None,
    ) -> JSON:
        """Screen a single name.

        Args:
            name: Person or organisation name to screen.
            threshold: Fuzzy-match threshold, an integer from 1 to 100. Overrides
                the server default; lower values return more, weaker candidates.
            vector_threshold: Vector-similarity threshold, from 0.0 to 1.0.
                Overrides the server default.
        """
        return self._get(
            "/sanctions/screen",
            params={"name": name, "threshold": threshold, "vector_threshold": vector_threshold},
        )

    def screen_names(self, names: Sequence[str]) -> JSON:
        """Screen up to 500 names in one request.

        Far cheaper than a loop over :meth:`screen`: one request against your
        rate limit instead of one per name.
        """
        return self._post(
            "/sanctions/screen-names", json=_names_body(names, limit=MAX_SCREEN_NAMES)
        )

    def screen_company(
        self,
        company_number: str,
        *,
        purpose: str | None = None,
        purpose_text: str | None = None,
    ) -> JSON:
        """Screen a company and its officers and PSCs against the sanctions lists.

        Screens the company's current and previous names, and the officers, PSCs,
        charge holders and overseas owners your account's declaration covers
        (companies in every role are always screened). **Requires an API key.**

        Returns the assessment's grouping (``company``, ``officers``, ``pscs``,
        ``charge_holders``, ``overseas_owners``) plus ``people_not_screened``, the
        number of people left out (0 when none were). A person who was not
        screened is not a person who was cleared: a result with
        ``people_not_screened`` above zero is not a clean result for those people.
        Matching is approximate, so treat every hit as a candidate for review.

        Args:
            company_number: Companies House number to screen.
            purpose: Why individuals are being screened. See
                :data:`kyccentral.PURPOSES`.
            purpose_text: Your own words when ``purpose`` is ``"other"``.
        """
        return self._get(
            "/sanctions/screen-company",
            params={
                "company_number": _seg(company_number, "company_number"),
                **_purpose_params(purpose, purpose_text),
            },
        )

    def entities(
        self,
        *,
        search: str | None = None,
        entity_type: str | None = None,
        sanctioned: bool | None = None,
        dataset: str | None = None,
        page: int | None = None,
        page_size: int | None = None,
    ) -> JSON:
        """Browse the underlying sanctions entities.

        Args:
            search: Substring filter on entity name.
            entity_type: e.g. ``"person"`` or ``"organization"``.
            sanctioned: Filter to currently-designated entities.
            dataset: Restrict to one source list, e.g. ``"gb_fcdo_sanctions"``.
        """
        return self._get(
            "/sanctions/entities",
            params=_entities_params(search, entity_type, sanctioned, dataset, page, page_size),
        )


class AsyncSanctions(AsyncResource):
    """Awaitable mirror of :class:`Sanctions`."""

    async def status(self) -> JSON:
        """Whether the screening dataset is loaded and ready."""
        return await self._get("/sanctions/status")

    async def meta(self) -> JSON:
        """Provenance of the loaded lists."""
        return await self._get("/sanctions/meta")

    async def screen(
        self,
        name: str,
        *,
        threshold: int | None = None,
        vector_threshold: float | None = None,
    ) -> JSON:
        """Screen a single name."""
        return await self._get(
            "/sanctions/screen",
            params={"name": name, "threshold": threshold, "vector_threshold": vector_threshold},
        )

    async def screen_names(self, names: Sequence[str]) -> JSON:
        """Screen up to 500 names in one request."""
        return await self._post(
            "/sanctions/screen-names", json=_names_body(names, limit=MAX_SCREEN_NAMES)
        )

    async def screen_company(
        self,
        company_number: str,
        *,
        purpose: str | None = None,
        purpose_text: str | None = None,
    ) -> JSON:
        """Screen a company and its officers and PSCs against the sanctions lists."""
        return await self._get(
            "/sanctions/screen-company",
            params={
                "company_number": _seg(company_number, "company_number"),
                **_purpose_params(purpose, purpose_text),
            },
        )

    async def entities(
        self,
        *,
        search: str | None = None,
        entity_type: str | None = None,
        sanctioned: bool | None = None,
        dataset: str | None = None,
        page: int | None = None,
        page_size: int | None = None,
    ) -> JSON:
        """Browse the underlying sanctions entities."""
        return await self._get(
            "/sanctions/entities",
            params=_entities_params(search, entity_type, sanctioned, dataset, page, page_size),
        )


class News(SyncResource):
    """Adverse media search. **Requires an active Professional subscription.**

    Name matching against news results is noisy by nature, so a hit here is a
    lead to review, not a finding. In an assessment these only raise a
    low-severity ``ADVERSE_MEDIA_UNCONFIRMED`` flag until an analyst confirms the
    specific article.
    """

    def search_names(self, names: Sequence[str]) -> JSON:
        """Search adverse media for a batch of names.

        The per-request cap is set server-side and can be tuned by the operator,
        so a large batch may be rejected with a 422.
        """
        return self._post("/news/search-names", json=_names_body(names))

    def search_entities(self, entities: Iterable[Mapping[str, Any]]) -> JSON:
        """Search adverse media for entities that each have several known names.

        Args:
            entities: Dicts of ``{"key": "...", "names": ["...", ...]}``. The key
                is yours to choose and is echoed back on the results, so use it to
                join hits onto your own records.
        """
        return self._post("/news/search-entities", json=_entities_body(entities))

    def screen_company(self, company_number: str) -> JSON:
        """Search adverse media for a company and its officers and PSCs."""
        return self._get(
            "/news/screen-company",
            params={"company_number": _seg(company_number, "company_number")},
        )

    def screen_entities(
        self,
        company_number: str,
        *,
        confirmed_overseas_entity_links: Sequence[str] | None = None,
        dismissed_overseas_entity_links: Sequence[str] | None = None,
        purpose: str | None = None,
        purpose_text: str | None = None,
    ) -> JSON:
        """The entities an adverse media search for this company covers.

        Returns the company's current and previous names, active officers, PSCs
        and extracted outstanding charge holders, each with the alias names
        searched together, the list (``"company"`` or ``"people"``) it belongs to
        and its source tags. Pass the list on to :meth:`search_entities` to run
        the search. This searches nothing and uses no quota. People in roles your
        account's declaration does not cover are left out and counted in
        ``people_not_screened``. **Requires a Professional subscription.**

        Args:
            company_number: Companies House number.
            confirmed_overseas_entity_links: Analyst-confirmed links between an
                overseas corporate party and its Register of Overseas Entities
                registration, each ``"<party name>||<OE number>"``. The linked
                entity's beneficial owners are searched too.
            dismissed_overseas_entity_links: Overseas-entity candidates you have
                rejected for a party, each ``"<party name>||<OE number>"``.
            purpose: Why individuals are being screened. See
                :data:`kyccentral.PURPOSES`.
            purpose_text: Your own words when ``purpose`` is ``"other"``.
        """
        return self._get(
            "/news/screen-entities",
            params={
                "company_number": _seg(company_number, "company_number"),
                **_overseas_link_params(
                    confirmed_overseas_entity_links, dismissed_overseas_entity_links
                ),
                **_purpose_params(purpose, purpose_text),
            },
        )

    def search_entities_result(self, search_id: str) -> JSON:
        """Poll a :meth:`search_entities` call that answered ``pending``.

        Returns the entries finished so far, or the final body once ``status`` is
        ``"done"`` (``"failed"`` if the search broke). A 404 means an unknown or
        expired id, or one that belongs to another user. Uses no quota.
        """
        return self._get(f"/news/search-entities/{_seg(search_id, 'search_id')}")

    def resolved_links(self, urls: Sequence[str]) -> JSON:
        """The destinations already known for unresolved Google ``goto`` links.

        Links an earlier search returned can resolve after it answered; this picks
        them up from cache. It never runs a search and uses no quota. Links with no
        known destination are left out of the ``{goto_url: {"url", "source"}}``
        result. Any signed-in key may call it.

        Args:
            urls: One to 200 links.

        Raises:
            ValueError: ``urls`` is empty or has more than 200 entries.
        """
        return self._post("/news/resolved-links", json=_resolved_links_body(urls))


class AsyncNews(AsyncResource):
    """Awaitable mirror of :class:`News`."""

    async def search_names(self, names: Sequence[str]) -> JSON:
        """Search adverse media for a batch of names."""
        return await self._post("/news/search-names", json=_names_body(names))

    async def search_entities(self, entities: Iterable[Mapping[str, Any]]) -> JSON:
        """Search adverse media for entities that each have several known names."""
        return await self._post("/news/search-entities", json=_entities_body(entities))

    async def screen_company(self, company_number: str) -> JSON:
        """Search adverse media for a company and its officers and PSCs."""
        return await self._get(
            "/news/screen-company",
            params={"company_number": _seg(company_number, "company_number")},
        )

    async def screen_entities(
        self,
        company_number: str,
        *,
        confirmed_overseas_entity_links: Sequence[str] | None = None,
        dismissed_overseas_entity_links: Sequence[str] | None = None,
        purpose: str | None = None,
        purpose_text: str | None = None,
    ) -> JSON:
        """The entities an adverse media search for this company covers."""
        return await self._get(
            "/news/screen-entities",
            params={
                "company_number": _seg(company_number, "company_number"),
                **_overseas_link_params(
                    confirmed_overseas_entity_links, dismissed_overseas_entity_links
                ),
                **_purpose_params(purpose, purpose_text),
            },
        )

    async def search_entities_result(self, search_id: str) -> JSON:
        """Poll a :meth:`search_entities` call that answered ``pending``."""
        return await self._get(f"/news/search-entities/{_seg(search_id, 'search_id')}")

    async def resolved_links(self, urls: Sequence[str]) -> JSON:
        """The destinations already known for unresolved Google ``goto`` links."""
        return await self._post("/news/resolved-links", json=_resolved_links_body(urls))


class OffshoreLeaks(SyncResource):
    """Screen against the ICIJ Offshore Leaks database.

    Covers the Panama, Paradise and Pandora Papers and the Offshore Leaks and
    Bahamas Leaks datasets. As with adverse media, matches are name-based and
    unconfirmed hits only raise a low-severity flag in an assessment.
    """

    def status(self) -> JSON:
        """Whether the Offshore Leaks dataset is available."""
        return self._get("/offshore-leaks/status")

    def screen_names(self, names: Sequence[str]) -> JSON:
        """Screen up to 500 names against the leaks datasets."""
        return self._post(
            "/offshore-leaks/screen-names", json=_names_body(names, limit=MAX_SCREEN_NAMES)
        )

    def screen_company(self, company_number: str) -> JSON:
        """Screen a company and its officers and PSCs against the leaks datasets."""
        return self._get(
            "/offshore-leaks/screen-company",
            params={"company_number": _seg(company_number, "company_number")},
        )

    def node(
        self,
        node_id: str,
        *,
        name: str | None = None,
        node_type: str | None = None,
    ) -> JSON:
        """Fetch one leaks node — an entity, officer, intermediary or address.

        Args:
            node_id: ICIJ node id, as returned on a screening match.
            name: Expected name, used to disambiguate when the id is ambiguous.
            node_type: Expected node type, used the same way.
        """
        return self._get(
            f"/offshore-leaks/node/{_seg(node_id, 'node_id')}",
            params={"name": name, "node_type": node_type},
        )


class AsyncOffshoreLeaks(AsyncResource):
    """Awaitable mirror of :class:`OffshoreLeaks`."""

    async def status(self) -> JSON:
        """Whether the Offshore Leaks dataset is available."""
        return await self._get("/offshore-leaks/status")

    async def screen_names(self, names: Sequence[str]) -> JSON:
        """Screen up to 500 names against the leaks datasets."""
        return await self._post(
            "/offshore-leaks/screen-names", json=_names_body(names, limit=MAX_SCREEN_NAMES)
        )

    async def screen_company(self, company_number: str) -> JSON:
        """Screen a company and its officers and PSCs against the leaks datasets."""
        return await self._get(
            "/offshore-leaks/screen-company",
            params={"company_number": _seg(company_number, "company_number")},
        )

    async def node(
        self,
        node_id: str,
        *,
        name: str | None = None,
        node_type: str | None = None,
    ) -> JSON:
        """Fetch one leaks node."""
        return await self._get(
            f"/offshore-leaks/node/{_seg(node_id, 'node_id')}",
            params={"name": name, "node_type": node_type},
        )


class Gleif(SyncResource):
    """Global LEI Foundation lookups — legal entity identifiers and parent chains."""

    def company(self, company_number: str) -> JSON:
        """The company's LEI record and its direct and ultimate parents."""
        return self._get(
            "/gleif/company", params={"company_number": _seg(company_number, "company_number")}
        )


class AsyncGleif(AsyncResource):
    """Awaitable mirror of :class:`Gleif`."""

    async def company(self, company_number: str) -> JSON:
        """The company's LEI record and its parents."""
        return await self._get(
            "/gleif/company", params={"company_number": _seg(company_number, "company_number")}
        )
