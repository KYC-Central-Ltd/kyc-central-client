"""The risk assessment endpoint — the reason this API exists.

``assess()`` runs a rule set against one company and returns every risk flag it
raised, alongside the evidence each rule was evaluated against.

**Queued assessments.** A cold assessment fans out to a dozen upstream sources
and can take longer than a sensible HTTP timeout, so the API may accept the
request with ``202 Accepted`` and a job id instead of holding the connection
open. This client hides that: it polls the job to completion and returns the
finished :class:`~kyccentral.models.Assessment` either way. Use ``wait=False``
to get the raw envelope back and drive the polling yourself.

A queued assessment can only be polled with the key or account that started it
(anyone else gets 404). When the assessment queue is at capacity an API-key caller
gets 429 with ``Retry-After`` instead of a 202; the retry policy covers that.
"""

from __future__ import annotations

import asyncio
import builtins
import time
from collections.abc import Sequence
from typing import Any

from .._transport import (
    AsyncResource,
    SyncResource,
    _overseas_link_params,
    _purpose_params,
    _seg,
)
from ..errors import JobFailedError, JobTimeoutError
from ..models import Assessment

__all__ = ["AsyncJobs", "AsyncKyc", "Jobs", "Kyc"]

JSON = dict[str, Any]

DEFAULT_POLL_INTERVAL = 2.0
DEFAULT_POLL_TIMEOUT = 180.0

_QUEUED_STATUSES = frozenset({"queued", "running"})


def _repeated(values: Sequence[str] | None) -> list[str] | None:
    """A repeatable query parameter: unset or empty sends nothing."""
    return list(values) if values else None


def _assess_params(
    company_number: str | None,
    q: str | None,
    *,
    rule_set_id: str | None,
    rule_code: str | None,
    confirmed_media_urls: Sequence[str] | None,
    confirmed_leak_ids: Sequence[str] | None,
    confirmed_psc_shareholder_links: Sequence[str] | None,
    dismissed_media_urls: Sequence[str] | None,
    dismissed_leak_ids: Sequence[str] | None,
    confirmed_officer_company_links: Sequence[str] | None,
    confirmed_overseas_entity_links: Sequence[str] | None,
    dismissed_overseas_entity_links: Sequence[str] | None,
    listed_overseas_entities: Sequence[str] | None,
    not_listed_overseas_entities: Sequence[str] | None,
    sector_registries: Sequence[str] | None,
    confirmed_fca_frn: str | None,
    fca_not_applicable: bool,
    fresh: bool,
    purpose: str | None,
    purpose_text: str | None,
) -> JSON:
    if not company_number and not q:
        raise ValueError("Provide either company_number or q.")
    if company_number and q:
        raise ValueError("Provide either company_number or q, not both.")
    return {
        "company_number": company_number,
        "q": q,
        "rule_set_id": rule_set_id,
        "rule_code": rule_code,
        "confirmed_media_url": _repeated(confirmed_media_urls),
        "dismissed_media_url": _repeated(dismissed_media_urls),
        "confirmed_leak_id": _repeated(confirmed_leak_ids),
        "dismissed_leak_id": _repeated(dismissed_leak_ids),
        "confirmed_psc_shareholder_link": _repeated(confirmed_psc_shareholder_links),
        "confirmed_officer_company_link": _repeated(confirmed_officer_company_links),
        **_overseas_link_params(confirmed_overseas_entity_links, dismissed_overseas_entity_links),
        "listed_overseas_entity": _repeated(listed_overseas_entities),
        "not_listed_overseas_entity": _repeated(not_listed_overseas_entities),
        "sector_registry": _repeated(sector_registries),
        "confirmed_fca_frn": confirmed_fca_frn,
        "fca_not_applicable": True if fca_not_applicable else None,
        "fresh": True if fresh else None,
        **_purpose_params(purpose, purpose_text),
    }


def _check_poll_args(poll_interval: float, poll_timeout: float) -> None:
    """Reject non-positive polling parameters before any request is made.

    A zero or negative interval would poll the jobs endpoint in a tight loop.
    """
    if not poll_interval > 0:
        raise ValueError("poll_interval must be > 0")
    if not poll_timeout > 0:
        raise ValueError("poll_timeout must be > 0")


def _is_queued(payload: Any) -> bool:
    """True when the API returned a job envelope rather than an assessment."""
    return isinstance(payload, dict) and "job_id" in payload and "company_number" not in payload


def _job_outcome(state: JSON) -> JSON | None:
    """Return the finished result, or ``None`` while the job is still running.

    Raises :class:`JobFailedError` when the API reports the job as failed.
    """
    status = state.get("status")
    job_id = state.get("job_id")

    if status in _QUEUED_STATUSES:
        return None
    if status == "error":
        raise JobFailedError(str(state.get("error") or "The assessment job failed."), job_id=job_id)
    if status == "done":
        result = state.get("result")
        if isinstance(result, dict):
            return result
        raise JobFailedError(
            "The assessment finished but its result was no longer available — please re-run.",
            job_id=job_id,
        )
    raise JobFailedError(f"Unexpected job status {status!r}.", job_id=job_id)


class Jobs(SyncResource):
    """Poll background jobs started by the API.

    You rarely need this directly: ``client.kyc.assess()`` polls for you.
    """

    def get(self, job_id: str) -> JSON:
        """Current state of a job: ``{"job_id", "status", "result"?, "error"?}``.

        ``status`` is one of ``queued``, ``running``, ``done`` or ``error``. A job
        can only be polled with the same key or account that started it; any other
        caller gets 404 "Job not found or expired".
        """
        return self._get(f"/jobs/{_seg(job_id, 'job_id')}")


class AsyncJobs(AsyncResource):
    """Awaitable mirror of :class:`Jobs`."""

    async def get(self, job_id: str) -> JSON:
        """Current state of a job."""
        return await self._get(f"/jobs/{_seg(job_id, 'job_id')}")


class Kyc(SyncResource):
    """Run risk assessments. **Requires an API key** on every plan.

    Free-plan keys are capped at a fixed number of assessments per calendar
    month; exceeding it raises
    :class:`~kyccentral.errors.RateLimitError`. Cached results and failed runs do
    not consume quota.
    """

    def assess(
        self,
        company_number: str | None = None,
        *,
        q: str | None = None,
        rule_set_id: str | None = None,
        rule_code: str | None = None,
        confirmed_media_urls: Sequence[str] | None = None,
        dismissed_media_urls: Sequence[str] | None = None,
        confirmed_leak_ids: Sequence[str] | None = None,
        dismissed_leak_ids: Sequence[str] | None = None,
        confirmed_psc_shareholder_links: Sequence[str] | None = None,
        confirmed_officer_company_links: Sequence[str] | None = None,
        confirmed_overseas_entity_links: Sequence[str] | None = None,
        dismissed_overseas_entity_links: Sequence[str] | None = None,
        listed_overseas_entities: Sequence[str] | None = None,
        not_listed_overseas_entities: Sequence[str] | None = None,
        sector_registries: Sequence[str] | None = None,
        confirmed_fca_frn: str | None = None,
        fca_not_applicable: bool = False,
        fresh: bool = False,
        purpose: str | None = None,
        purpose_text: str | None = None,
        wait: bool = True,
        poll_interval: float = DEFAULT_POLL_INTERVAL,
        poll_timeout: float = DEFAULT_POLL_TIMEOUT,
    ) -> Assessment | JSON:
        """Assess one company against a rule set.

        Args:
            company_number: Companies House number, e.g. ``"00445790"``. Mutually
                exclusive with ``q``.
            q: Company name to search — the top search result is assessed. Use
                this only when you do not have a number; prefer ``company_number``
                so you always know which entity you screened.
            rule_set_id: Rule set slug. Defaults to the API's ``"default"`` set.
                Call ``client.rule_sets.list()`` for the available sets.
            rule_code: Run a single rule instead of a whole set, e.g.
                ``"ACCOUNTS_OVERDUE"``. Overrides ``rule_set_id``.
            confirmed_media_urls: Adverse-media article keys (an ``article_key``, or
                a legacy article URL) an analyst has reviewed and confirmed as genuine.
                Recorded and passed to the AI analysis. Does not change severity:
                adverse-media flags always stay at low-severity ``ADVERSE_MEDIA_UNCONFIRMED``.
            dismissed_media_urls: Adverse-media article keys (an ``article_key``, or
                a legacy article URL) an analyst has confirmed as not relevant.
                Drops ``ADVERSE_MEDIA_UNCONFIRMED`` for those articles.
            confirmed_leak_ids: ICIJ Offshore Leaks match ids an analyst has
                confirmed as genuine. Raises ``OFFSHORE_LEAKS_HIT`` for those
                matches in place of the low-severity ``OFFSHORE_LEAKS_UNCONFIRMED``.
            dismissed_leak_ids: ICIJ Offshore Leaks match ids an analyst has
                confirmed as not relevant. Drops the Offshore Leaks flag for those
                matches.
            confirmed_psc_shareholder_links: Analyst-confirmed identity links
                between a PSC and a shareholder, each formatted
                ``"<psc name>||<shareholder name>"``.
            confirmed_officer_company_links: Analyst-confirmed links between a
                corporate officer and the registered company it is, each formatted
                ``"<officer name>||<company number>"``.
                ``companies.officer_company_matches`` suggests candidates.
            confirmed_overseas_entity_links: Analyst-confirmed links between an
                overseas corporate party (PSC, officer, shareholder or charge
                holder) and its Register of Overseas Entities registration, each
                ``"<party name>||<OE number>"``.
            dismissed_overseas_entity_links: Overseas-entity candidates the caller
                has rejected for a party, each ``"<party name>||<OE number>"``. A
                dismissed candidate is never linked automatically.
            listed_overseas_entities: Linked overseas entities (OE numbers) you have
                marked as listed. Overrides the GLEIF check: suppresses
                ``OE_NO_BENEFICIAL_OWNER_IDENTIFIED`` and lets a PSC chain ending
                there count as a listed group.
            not_listed_overseas_entities: Linked overseas entities (OE numbers) you
                have marked as not listed, overriding the GLEIF check.
            sector_registries: Sector registries to check, any of ``"fca"``,
                ``"gambling"``, ``"hmrc_mlr"``, ``"sra"`` and ``"cqc"`` (passed
                through, not validated here). Only listed registries are checked.
                Without any, the FCA register is checked only when
                ``confirmed_fca_frn`` is given.
            confirmed_fca_frn: An analyst-confirmed FCA firm reference number
                (FRN) for this company. At most 10 characters. Ignored when
                ``sector_registries`` is given without ``"fca"``. FCA is **not**
                checked by default: it needs this or ``"fca"`` in
                ``sector_registries``.
            fca_not_applicable: Do not check the FCA register. Ignored when
                ``sector_registries`` includes ``"fca"``.
            fresh: Skip the result cache and run the assessment again. Rate limits
                apply as usual, and on the free plan it uses one of the month's
                assessments once it completes. Without it, a cached result comes
                back with ``cached`` true and its original ``checked_at``.
            purpose: Why individuals are being screened, one of
                :data:`kyccentral.PURPOSES`. Without one, your account's default
                applies. ``"other"`` needs ``purpose_text``.
            purpose_text: Your own words when ``purpose`` is ``"other"``, up to
                300 characters.
            wait: When True (the default), poll a queued assessment to completion
                and return the finished result. When False, return the raw
                ``{"job_id": ..., "status": "queued"}`` envelope immediately if
                the API queued the work.
            poll_interval: Seconds between polls of a queued job.
            poll_timeout: Give up waiting after this many seconds and raise
                :class:`~kyccentral.errors.JobTimeoutError`.

        Returns:
            An :class:`~kyccentral.models.Assessment`. With ``wait=False`` a
            queued request returns the job envelope as a plain ``dict`` instead.

        Raises:
            ValueError: Neither or both of ``company_number`` and ``q`` given, or
                ``poll_interval`` / ``poll_timeout`` is not greater than zero.
            ~kyccentral.errors.AuthenticationError: No API key configured.
            ~kyccentral.errors.NotFoundError: No such company, rule set or rule.
            ~kyccentral.errors.RateLimitError: Rate limit or monthly free quota hit.
            ~kyccentral.errors.JobTimeoutError: Queued assessment outran ``poll_timeout``.
        """
        _check_poll_args(poll_interval, poll_timeout)
        payload = self._get(
            "/kyc/assess",
            params=_assess_params(
                company_number,
                q,
                rule_set_id=rule_set_id,
                rule_code=rule_code,
                confirmed_media_urls=confirmed_media_urls,
                confirmed_leak_ids=confirmed_leak_ids,
                confirmed_psc_shareholder_links=confirmed_psc_shareholder_links,
                dismissed_media_urls=dismissed_media_urls,
                dismissed_leak_ids=dismissed_leak_ids,
                confirmed_officer_company_links=confirmed_officer_company_links,
                confirmed_overseas_entity_links=confirmed_overseas_entity_links,
                dismissed_overseas_entity_links=dismissed_overseas_entity_links,
                listed_overseas_entities=listed_overseas_entities,
                not_listed_overseas_entities=not_listed_overseas_entities,
                sector_registries=sector_registries,
                confirmed_fca_frn=confirmed_fca_frn,
                fca_not_applicable=fca_not_applicable,
                fresh=fresh,
                purpose=purpose,
                purpose_text=purpose_text,
            ),
        )

        if not _is_queued(payload):
            return Assessment.from_dict(payload)
        if not wait:
            return payload

        return Assessment.from_dict(
            self._await_job(str(payload["job_id"]), poll_interval, poll_timeout)
        )

    def _await_job(self, job_id: str, poll_interval: float, poll_timeout: float) -> JSON:
        deadline = time.monotonic() + poll_timeout
        while True:
            state = self._get(f"/jobs/{_seg(job_id, 'job_id')}")
            result = _job_outcome(state)
            if result is not None:
                return result
            if time.monotonic() + poll_interval > deadline:
                raise JobTimeoutError(
                    f"Assessment job {job_id} did not finish within {poll_timeout:g}s. "
                    "It may still complete — re-running the same request will return "
                    "the cached result once it does.",
                    job_id=job_id,
                )
            time.sleep(poll_interval)


class AsyncKyc(AsyncResource):
    """Awaitable mirror of :class:`Kyc`. See there for full documentation."""

    async def assess(
        self,
        company_number: str | None = None,
        *,
        q: str | None = None,
        rule_set_id: str | None = None,
        rule_code: str | None = None,
        confirmed_media_urls: Sequence[str] | None = None,
        dismissed_media_urls: Sequence[str] | None = None,
        confirmed_leak_ids: Sequence[str] | None = None,
        dismissed_leak_ids: Sequence[str] | None = None,
        confirmed_psc_shareholder_links: Sequence[str] | None = None,
        confirmed_officer_company_links: Sequence[str] | None = None,
        confirmed_overseas_entity_links: Sequence[str] | None = None,
        dismissed_overseas_entity_links: Sequence[str] | None = None,
        listed_overseas_entities: Sequence[str] | None = None,
        not_listed_overseas_entities: Sequence[str] | None = None,
        sector_registries: Sequence[str] | None = None,
        confirmed_fca_frn: str | None = None,
        fca_not_applicable: bool = False,
        fresh: bool = False,
        purpose: str | None = None,
        purpose_text: str | None = None,
        wait: bool = True,
        poll_interval: float = DEFAULT_POLL_INTERVAL,
        poll_timeout: float = DEFAULT_POLL_TIMEOUT,
    ) -> Assessment | JSON:
        """Assess one company against a rule set."""
        _check_poll_args(poll_interval, poll_timeout)
        payload = await self._get(
            "/kyc/assess",
            params=_assess_params(
                company_number,
                q,
                rule_set_id=rule_set_id,
                rule_code=rule_code,
                confirmed_media_urls=confirmed_media_urls,
                confirmed_leak_ids=confirmed_leak_ids,
                confirmed_psc_shareholder_links=confirmed_psc_shareholder_links,
                dismissed_media_urls=dismissed_media_urls,
                dismissed_leak_ids=dismissed_leak_ids,
                confirmed_officer_company_links=confirmed_officer_company_links,
                confirmed_overseas_entity_links=confirmed_overseas_entity_links,
                dismissed_overseas_entity_links=dismissed_overseas_entity_links,
                listed_overseas_entities=listed_overseas_entities,
                not_listed_overseas_entities=not_listed_overseas_entities,
                sector_registries=sector_registries,
                confirmed_fca_frn=confirmed_fca_frn,
                fca_not_applicable=fca_not_applicable,
                fresh=fresh,
                purpose=purpose,
                purpose_text=purpose_text,
            ),
        )

        if not _is_queued(payload):
            return Assessment.from_dict(payload)
        if not wait:
            return payload

        return Assessment.from_dict(
            await self._await_job(str(payload["job_id"]), poll_interval, poll_timeout)
        )

    async def _await_job(self, job_id: str, poll_interval: float, poll_timeout: float) -> JSON:
        loop_deadline = time.monotonic() + poll_timeout
        while True:
            state = await self._get(f"/jobs/{_seg(job_id, 'job_id')}")
            result = _job_outcome(state)
            if result is not None:
                return result
            if time.monotonic() + poll_interval > loop_deadline:
                raise JobTimeoutError(
                    f"Assessment job {job_id} did not finish within {poll_timeout:g}s. "
                    "It may still complete — re-running the same request will return "
                    "the cached result once it does.",
                    job_id=job_id,
                )
            await asyncio.sleep(poll_interval)


class RuleSets(SyncResource):
    """Discover the rule sets available to your key."""

    def list(self) -> builtins.list[JSON]:
        """Every rule set you can run: built-ins plus your workspace sets."""
        return self._get("/rule-sets")


class AsyncRuleSets(AsyncResource):
    """Awaitable mirror of :class:`RuleSets`."""

    async def list(self) -> builtins.list[JSON]:
        """Every rule set you can run."""
        return await self._get("/rule-sets")


class Rules(SyncResource):
    """Discover individual rules and the company fields they can test."""

    def list(self) -> builtins.list[JSON]:
        """Every rule, with its code, severity and rationale."""
        return self._get("/rules")

    def fields(self) -> Any:
        """Company data fields exposed to configurable rule conditions."""
        return self._get("/rules/fields")


class AsyncRules(AsyncResource):
    """Awaitable mirror of :class:`Rules`."""

    async def list(self) -> builtins.list[JSON]:
        """Every rule, with its code, severity and rationale."""
        return await self._get("/rules")

    async def fields(self) -> Any:
        """Company data fields exposed to configurable rule conditions."""
        return await self._get("/rules/fields")


__all__ += ["AsyncRuleSets", "AsyncRules", "RuleSets", "Rules"]
