"""Endpoints and parameters added to catch up with the API, on both client flavours."""

from __future__ import annotations

import inspect
import json
from collections.abc import Callable
from typing import Any
from urllib.parse import parse_qsl

import httpx
import pytest
import respx

from kyccentral import AsyncKYCCentral, KYCCentral

from .conftest import BASE_URL


@pytest.fixture(params=["sync", "async"])
def any_client(request: pytest.FixtureRequest) -> Any:
    """Each test runs once against the sync client and once against its Async twin."""
    return request.getfixturevalue("client" if request.param == "sync" else "async_client")


async def call(client: KYCCentral | AsyncKYCCentral, fn: Callable[[Any], Any]) -> Any:
    result = fn(client)
    return await result if inspect.isawaitable(result) else result


def query(route: respx.Route) -> list[tuple[str, str]]:
    return parse_qsl(route.calls[-1].request.url.query.decode(), keep_blank_values=True)


def body(route: respx.Route) -> Any:
    return json.loads(route.calls[-1].request.content)


@pytest.mark.parametrize(
    ("fn", "method", "path", "expected_query"),
    [
        (
            lambda c: c.companies.charge_filings("00445790"),
            "GET",
            "/v1/companies/00445790/charges/filings",
            [],
        ),
        (
            lambda c: c.companies.parent_registers("00445790"),
            "GET",
            "/v1/companies/00445790/ownership/parent-registers",
            [],
        ),
        (
            lambda c: c.companies.parent_registers(
                "00445790",
                confirmed_overseas_entity_links=["Acme||OE000001", "Beta||OE000002"],
                dismissed_overseas_entity_links=["Gamma||OE000003"],
            ),
            "GET",
            "/v1/companies/00445790/ownership/parent-registers",
            [
                ("confirmed_overseas_entity_link", "Acme||OE000001"),
                ("confirmed_overseas_entity_link", "Beta||OE000002"),
                ("dismissed_overseas_entity_link", "Gamma||OE000003"),
            ],
        ),
        (
            lambda c: c.sanctions.screen_company("00445790"),
            "GET",
            "/v1/sanctions/screen-company",
            [("company_number", "00445790")],
        ),
        (
            lambda c: c.sanctions.screen_company(
                "00445790", purpose="other", purpose_text="Supplier review"
            ),
            "GET",
            "/v1/sanctions/screen-company",
            [
                ("company_number", "00445790"),
                ("purpose", "other"),
                ("purpose_text", "Supplier review"),
            ],
        ),
        (
            lambda c: c.news.screen_entities(
                "00445790",
                confirmed_overseas_entity_links=["Acme||OE000001"],
                dismissed_overseas_entity_links=["Gamma||OE000003"],
                purpose="cdd_onboarding",
            ),
            "GET",
            "/v1/news/screen-entities",
            [
                ("company_number", "00445790"),
                ("confirmed_overseas_entity_link", "Acme||OE000001"),
                ("dismissed_overseas_entity_link", "Gamma||OE000003"),
                ("purpose", "cdd_onboarding"),
            ],
        ),
        (
            lambda c: c.news.search_entities_result("abc-123"),
            "GET",
            "/v1/news/search-entities/abc-123",
            [],
        ),
        (
            lambda c: c.sector_registries.variant_search("hmrc_mlr", "00445790"),
            "GET",
            "/v1/sector-registries/hmrc_mlr/variant-search",
            [("company_number", "00445790")],
        ),
    ],
)
@respx.mock
async def test_new_endpoint_routing(
    any_client: Any,
    fn: Callable[[Any], Any],
    method: str,
    path: str,
    expected_query: list[tuple[str, str]],
) -> None:
    route = respx.request(method, url__startswith=f"{BASE_URL}{path}").mock(
        return_value=httpx.Response(200, json={"ok": True})
    )
    assert await call(any_client, fn) == {"ok": True}
    assert route.calls[0].request.url.path == path
    assert query(route) == expected_query


@respx.mock
async def test_resolved_links_posts_the_urls(any_client: Any) -> None:
    route = respx.post(f"{BASE_URL}/v1/news/resolved-links").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.news.resolved_links(["https://news.google.com/a"]))
    assert body(route) == {"urls": ["https://news.google.com/a"]}
    assert query(route) == []
    await call(any_client, lambda c: c.news.resolved_links(["u"] * 200))
    assert len(body(route)["urls"]) == 200


@pytest.mark.parametrize("urls", [[], ["u"] * 201])
async def test_resolved_links_validates_the_count(any_client: Any, urls: list[str]) -> None:
    with pytest.raises(ValueError, match="urls"):
        await call(any_client, lambda c: c.news.resolved_links(urls))


@pytest.mark.parametrize("registry", ["gambling", "hmrc_mlr", "sra", "cqc"])
@respx.mock
async def test_variant_search_accepts_each_registry(any_client: Any, registry: str) -> None:
    route = respx.get(f"{BASE_URL}/v1/sector-registries/{registry}/variant-search").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.sector_registries.variant_search(registry, "00445790"))
    assert route.called


@pytest.mark.parametrize("registry", ["fca", "Gambling", "", "../x"])
async def test_variant_search_rejects_other_registries(any_client: Any, registry: str) -> None:
    with pytest.raises(ValueError, match="registry must be one of"):
        await call(any_client, lambda c: c.sector_registries.variant_search(registry, "1"))


async def test_path_segments_are_validated(any_client: Any) -> None:
    for fn in (
        lambda c: c.companies.charge_filings(" "),
        lambda c: c.companies.parent_registers(""),
        lambda c: c.news.search_entities_result(" "),
        lambda c: c.sector_registries.variant_search("sra", ""),
        lambda c: c.sanctions.screen_company(" "),
        lambda c: c.news.screen_entities(""),
    ):
        with pytest.raises(ValueError, match="non-empty"):
            await call(any_client, fn)
