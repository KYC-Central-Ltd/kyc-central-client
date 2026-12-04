"""Parameters added to existing endpoints, checked on the wire on both client flavours."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import httpx
import pytest
import respx

from .conftest import BASE_URL
from .test_api_catch_up import any_client, body, call, query  # noqa: F401

_PURPOSE = {"purpose": "cdd_onboarding", "purpose_text": "Onboarding"}
_PURPOSE_QUERY = [("purpose", "cdd_onboarding"), ("purpose_text", "Onboarding")]


@respx.mock
async def test_assess_sends_every_new_parameter_on_the_wire(
    any_client: Any,  # noqa: F811
    assessment_payload: dict[str, Any],
) -> None:
    route = respx.get(url__startswith=f"{BASE_URL}/v1/kyc/assess").mock(
        return_value=httpx.Response(200, json=assessment_payload)
    )
    await call(
        any_client,
        lambda c: c.kyc.assess(
            "00445790",
            fresh=True,
            sector_registries=["fca", "gambling"],
            listed_overseas_entities=["OE000001"],
            not_listed_overseas_entities=["OE000002", "OE000003"],
            confirmed_overseas_entity_links=["Acme||OE000001"],
            dismissed_overseas_entity_links=["Beta||OE000004"],
            purpose="other",
            purpose_text="Supplier review",
        ),
    )
    assert query(route) == [
        ("company_number", "00445790"),
        ("confirmed_overseas_entity_link", "Acme||OE000001"),
        ("dismissed_overseas_entity_link", "Beta||OE000004"),
        ("listed_overseas_entity", "OE000001"),
        ("not_listed_overseas_entity", "OE000002"),
        ("not_listed_overseas_entity", "OE000003"),
        ("sector_registry", "fca"),
        ("sector_registry", "gambling"),
        ("fresh", "true"),
        ("purpose", "other"),
        ("purpose_text", "Supplier review"),
    ]


@respx.mock
async def test_assess_sends_none_of_the_new_parameters_when_unset(
    any_client: Any,  # noqa: F811
    assessment_payload: dict[str, Any],
) -> None:
    route = respx.get(url__startswith=f"{BASE_URL}/v1/kyc/assess").mock(
        return_value=httpx.Response(200, json=assessment_payload)
    )
    await call(
        any_client,
        lambda c: c.kyc.assess("00445790", fresh=False, sector_registries=[], purpose=None),
    )
    assert query(route) == [("company_number", "00445790")]


@respx.mock
async def test_psc_chain_tree_sends_repeated_singular_link_keys(
    any_client: Any,  # noqa: F811
) -> None:
    route = respx.get(f"{BASE_URL}/v1/companies/00445790/psc-chain-tree").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.companies.psc_chain_tree("00445790"))
    assert query(route) == []
    await call(
        any_client,
        lambda c: c.companies.psc_chain_tree(
            "00445790",
            confirmed_overseas_entity_links=["A||OE1", "B||OE2"],
            dismissed_overseas_entity_links=["C||OE3"],
        ),
    )
    assert query(route) == [
        ("confirmed_overseas_entity_link", "A||OE1"),
        ("confirmed_overseas_entity_link", "B||OE2"),
        ("dismissed_overseas_entity_link", "C||OE3"),
    ]


@pytest.mark.parametrize(
    ("fn", "path", "expected_query"),
    [
        (
            lambda c: c.sanctions.screen("Alice Example", **_PURPOSE, company_number="00445790"),
            "/v1/sanctions/screen",
            [("name", "Alice Example"), ("company_number", "00445790"), *_PURPOSE_QUERY],
        ),
        (
            lambda c: c.sanctions.entities(search="x", **_PURPOSE, company_number="1"),
            "/v1/sanctions/entities",
            [("search", "x"), ("company_number", "1"), *_PURPOSE_QUERY],
        ),
        (
            lambda c: c.news.screen_company("00445790", **_PURPOSE),
            "/v1/news/screen-company",
            [("company_number", "00445790"), *_PURPOSE_QUERY],
        ),
        (
            lambda c: c.offshore_leaks.screen_company("00445790", **_PURPOSE),
            "/v1/offshore-leaks/screen-company",
            [("company_number", "00445790"), *_PURPOSE_QUERY],
        ),
        (
            lambda c: c.offshore_leaks.node("n1", name="A", company_number="1", **_PURPOSE),
            "/v1/offshore-leaks/node/n1",
            [("name", "A"), ("company_number", "1"), *_PURPOSE_QUERY],
        ),
        (
            lambda c: c.companies.disqualifications("00445790", **_PURPOSE),
            "/v1/companies/00445790/disqualifications",
            _PURPOSE_QUERY,
        ),
        (
            lambda c: c.companies.officer_disqualification("00445790", "off1", **_PURPOSE),
            "/v1/companies/00445790/officers/off1/disqualification",
            _PURPOSE_QUERY,
        ),
    ],
)
@respx.mock
async def test_purpose_and_company_number_on_get_methods(
    any_client: Any,  # noqa: F811
    fn: Callable[[Any], Any],
    path: str,
    expected_query: list[tuple[str, str]],
) -> None:
    route = respx.get(url__startswith=f"{BASE_URL}{path}").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, fn)
    assert query(route) == expected_query


@pytest.mark.parametrize(
    ("fn", "path"),
    [
        (
            lambda c: c.sanctions.screen_names(["Alice Example"], company_number="1", **_PURPOSE),
            "/v1/sanctions/screen-names",
        ),
        (
            lambda c: c.offshore_leaks.screen_names(
                ["Alice Example"], company_number="1", **_PURPOSE
            ),
            "/v1/offshore-leaks/screen-names",
        ),
        (
            lambda c: c.news.search_names(["Alice Example"], company_number="1", **_PURPOSE),
            "/v1/news/search-names",
        ),
    ],
)
@respx.mock
async def test_purpose_and_company_number_are_query_params_on_post_methods(
    any_client: Any,  # noqa: F811
    fn: Callable[[Any], Any],
    path: str,
) -> None:
    route = respx.post(f"{BASE_URL}{path}").mock(return_value=httpx.Response(200, json={}))
    await call(any_client, fn)
    assert query(route) == [("company_number", "1"), *_PURPOSE_QUERY]
    assert body(route) == {"names": ["Alice Example"]}


@respx.mock
async def test_post_lookups_send_no_query_when_context_is_unset(
    any_client: Any,  # noqa: F811
) -> None:
    route = respx.post(f"{BASE_URL}/v1/sanctions/screen-names").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.sanctions.screen_names(["Alice Example"]))
    assert query(route) == []


@respx.mock
async def test_analysis_company_and_report_data_carry_purpose_in_the_body(
    any_client: Any,  # noqa: F811
) -> None:
    company = respx.post(f"{BASE_URL}/v1/analysis/company").mock(
        return_value=httpx.Response(200, json={})
    )
    report = respx.post(f"{BASE_URL}/v1/billing/report-data").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.analysis.company("00445790", **_PURPOSE))
    await call(any_client, lambda c: c.reports.data("00445790", **_PURPOSE))
    expected = {"company_number": "00445790", **_PURPOSE}
    assert body(company) == expected
    assert body(report) == expected
    assert query(company) == query(report) == []

    await call(any_client, lambda c: c.analysis.company("00445790"))
    await call(any_client, lambda c: c.reports.data("00445790"))
    assert body(company) == body(report) == {"company_number": "00445790"}


@respx.mock
async def test_search_entities_sends_group_sources_and_wait_seconds(
    any_client: Any,  # noqa: F811
) -> None:
    route = respx.post(f"{BASE_URL}/v1/news/search-entities").mock(
        return_value=httpx.Response(200, json={"status": "pending", "search_id": "s1"})
    )
    sources = [{"label": "PSC", "detail": "Acme Holdings"}, {"label": "Officer"}]
    result = await call(
        any_client,
        lambda c: c.news.search_entities(
            [
                {"key": "p1", "names": ["Alice Example"], "group": "people", "sources": sources},
                {"key": "c1", "names": ["Acme Ltd"], "group": "company"},
                {"key": "x1", "names": ["Other"]},
            ],
            wait_seconds=10,
            company_number="00445790",
            **_PURPOSE,
        ),
    )
    assert result["search_id"] == "s1"
    assert body(route) == {
        "entities": [
            {"key": "p1", "names": ["Alice Example"], "group": "people", "sources": sources},
            {"key": "c1", "names": ["Acme Ltd"], "group": "company"},
            {"key": "x1", "names": ["Other"]},
        ],
        "wait_seconds": 10,
    }
    assert query(route) == [("company_number", "00445790"), *_PURPOSE_QUERY]


@respx.mock
async def test_search_entities_without_wait_seconds_has_no_such_field(
    any_client: Any,  # noqa: F811
) -> None:
    route = respx.post(f"{BASE_URL}/v1/news/search-entities").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(any_client, lambda c: c.news.search_entities([{"key": "k", "names": ["N"]}]))
    assert body(route) == {"entities": [{"key": "k", "names": ["N"]}]}


@pytest.mark.parametrize("wait_seconds", [0, 0.5, 30.1, 31, -1, True])
async def test_search_entities_rejects_out_of_range_wait_seconds(
    any_client: Any,  # noqa: F811
    wait_seconds: Any,
) -> None:
    with pytest.raises(ValueError, match="wait_seconds"):
        await call(
            any_client,
            lambda c: c.news.search_entities(
                [{"key": "k", "names": ["N"]}], wait_seconds=wait_seconds
            ),
        )


@pytest.mark.parametrize("wait_seconds", [1, 1.0, 30, 30.0])
@respx.mock
async def test_search_entities_accepts_the_wait_seconds_bounds(
    any_client: Any,  # noqa: F811
    wait_seconds: float,
) -> None:
    route = respx.post(f"{BASE_URL}/v1/news/search-entities").mock(
        return_value=httpx.Response(200, json={})
    )
    await call(
        any_client,
        lambda c: c.news.search_entities([{"key": "k", "names": ["N"]}], wait_seconds=wait_seconds),
    )
    assert body(route)["wait_seconds"] == wait_seconds


async def test_search_entities_validates_group_and_keeps_key_and_name_checks(
    any_client: Any,  # noqa: F811
) -> None:
    with pytest.raises(ValueError, match="group must be one of"):
        await call(
            any_client,
            lambda c: c.news.search_entities([{"key": "k", "names": ["N"], "group": "trust"}]),
        )
    with pytest.raises(ValueError, match="non-empty 'key'"):
        await call(any_client, lambda c: c.news.search_entities([{"names": ["N"]}]))
    with pytest.raises(ValueError, match="at least one name"):
        await call(any_client, lambda c: c.news.search_entities([{"key": "k", "names": []}]))
