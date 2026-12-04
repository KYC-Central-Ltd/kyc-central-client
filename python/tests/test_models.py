"""Assessment model: rule statuses, run scope and the typed fields added with them."""

from __future__ import annotations

from typing import Any

import pytest

from kyccentral import Assessment, RiskLevel, RuleStatus


def _rule(status: Any, **extra: Any) -> dict[str, Any]:
    return {
        "code": "R",
        "name": "Rule",
        "description": "d",
        "severity": "low",
        "status": status,
        **extra,
    }


def test_to_review_status_parses(assessment_payload: dict[str, Any]) -> None:
    assessment_payload["rule_results"].append(_rule("to_review", reason="3 possible matches"))
    parsed = Assessment.from_dict(assessment_payload)
    reviewing = parsed.rules_with_status(RuleStatus.TO_REVIEW)
    assert [r.reason for r in reviewing] == ["3 possible matches"]
    assert RuleStatus.TO_REVIEW.value == "to_review"


@pytest.mark.parametrize("status", ["bogus", "", None, 7, "TO_REVIEW "])
def test_unrecognised_or_missing_rule_status_is_unknown_not_not_evaluated(
    assessment_payload: dict[str, Any], status: Any
) -> None:
    assessment_payload["rule_results"] = [_rule(status)]
    parsed = Assessment.from_dict(assessment_payload)
    assert parsed.rule_results[0].status is RuleStatus.UNKNOWN
    assert parsed.rules_with_status(RuleStatus.NOT_EVALUATED) == []
    assert parsed.rule_results[0].raw["status"] == status


def test_missing_rule_status_key_is_unknown(assessment_payload: dict[str, Any]) -> None:
    rule = _rule("passed")
    del rule["status"]
    assessment_payload["rule_results"] = [rule]
    assert Assessment.from_dict(assessment_payload).rule_results[0].status is RuleStatus.UNKNOWN


def test_rules_with_status_not_evaluated_excludes_to_review(
    assessment_payload: dict[str, Any],
) -> None:
    assessment_payload["rule_results"] = [
        _rule("not_evaluated", not_evaluated_kind="needs_plan"),
        _rule("to_review"),
        _rule("passed"),
    ]
    parsed = Assessment.from_dict(assessment_payload)
    not_evaluated = parsed.rules_with_status(RuleStatus.NOT_EVALUATED)
    assert len(not_evaluated) == 1
    assert not_evaluated[0].not_evaluated_kind == "needs_plan"


def test_not_evaluated_kind_is_a_plain_string_or_none(assessment_payload: dict[str, Any]) -> None:
    assessment_payload["rule_results"] = [
        _rule("not_evaluated", not_evaluated_kind="some_future_kind"),
        _rule("passed"),
        _rule("passed", not_evaluated_kind=None),
    ]
    kinds = [r.not_evaluated_kind for r in Assessment.from_dict(assessment_payload).rule_results]
    assert kinds == ["some_future_kind", None, None]


def test_new_fields_parse(assessment_payload: dict[str, Any]) -> None:
    factors = [{"code": "UK_PLC", "title": "Listed", "since": "2020-01-01", "text": "Reg 37(3)"}]
    assessment_payload.update(
        cached=True,
        scope="ch_only",
        people_screening={"roles": ["officers_pscs", "charge_holders"], "declaration_id": "d1"},
        people_screening_off=True,
        lower_risk_factors=factors,
        overseas_links_summary={"links": []},
    )
    parsed = Assessment.from_dict(assessment_payload)
    assert parsed.cached is True
    assert parsed.scope == "ch_only"
    assert parsed.people_screening == {
        "roles": ["officers_pscs", "charge_holders"],
        "declaration_id": "d1",
    }
    assert parsed.people_screening_off is True
    assert parsed.lower_risk_factors == factors
    # Fields that stay untyped are still on raw.
    assert parsed.raw["overseas_links_summary"] == {"links": []}
    assert not hasattr(parsed, "overseas_links_summary")


def test_new_fields_default_when_absent(assessment_payload: dict[str, Any]) -> None:
    for key in (
        "cached",
        "scope",
        "people_screening",
        "people_screening_off",
        "lower_risk_factors",
    ):
        del assessment_payload[key]
    parsed = Assessment.from_dict(assessment_payload)
    assert parsed.cached is False
    assert parsed.scope == "full"
    assert parsed.people_screening == {}
    assert parsed.people_screening_off is False
    assert parsed.lower_risk_factors == []


def test_lower_risk_factors_never_change_risk_level(assessment_payload: dict[str, Any]) -> None:
    before = Assessment.from_dict(assessment_payload).risk_level
    assessment_payload["lower_risk_factors"] = [
        {"code": "X", "title": "t", "since": None, "text": "x"}
    ]
    assert Assessment.from_dict(assessment_payload).risk_level is before is RiskLevel.MEDIUM


def test_ch_only_people_screening_off_is_not_partial_and_not_a_clean_result(
    assessment_payload: dict[str, Any],
) -> None:
    not_run = {"available": False, "not_run": True}
    assessment_payload.update(
        scope="ch_only",
        people_screening_off=True,
        flags=[],
        sanctions_summary=not_run,
        adverse_media_summary=not_run,
    )
    parsed = Assessment.from_dict(assessment_payload)
    assert parsed.scope == "ch_only"
    assert parsed.people_screening_off is True
    assert parsed.is_partial is False
    # No flags, but the screens did not run: is_clear only ever means "no flags".
    assert parsed.is_clear is True
    assert parsed.sanctions_summary == not_run
