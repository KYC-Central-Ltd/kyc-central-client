"""Resource namespaces exposed as attributes on the client.

Each namespace has a blocking class and an ``Async``-prefixed awaitable twin with
the same method names and signatures, so porting code between
:class:`~kyccentral.KYCCentral` and :class:`~kyccentral.AsyncKYCCentral` is a
matter of adding ``await``.
"""

from .analysis import Analysis, AsyncAnalysis
from .companies import AsyncCompanies, Companies
from .kyc import (
    AsyncJobs,
    AsyncKyc,
    AsyncRules,
    AsyncRuleSets,
    Jobs,
    Kyc,
    Rules,
    RuleSets,
)
from .registries import (
    AsyncCharity,
    AsyncJurisdictions,
    AsyncOffshoreJurisdictions,
    AsyncSectorRegistries,
    Charity,
    Jurisdictions,
    OffshoreJurisdictions,
    SectorRegistries,
)
from .reports import AsyncReports, Reports
from .screening import (
    AsyncGleif,
    AsyncNews,
    AsyncOffshoreLeaks,
    AsyncSanctions,
    Gleif,
    News,
    OffshoreLeaks,
    Sanctions,
)

__all__ = [
    "Analysis",
    "AsyncAnalysis",
    "AsyncCharity",
    "AsyncCompanies",
    "AsyncGleif",
    "AsyncJobs",
    "AsyncJurisdictions",
    "AsyncKyc",
    "AsyncNews",
    "AsyncOffshoreJurisdictions",
    "AsyncOffshoreLeaks",
    "AsyncReports",
    "AsyncRuleSets",
    "AsyncRules",
    "AsyncSanctions",
    "AsyncSectorRegistries",
    "Charity",
    "Companies",
    "Gleif",
    "Jobs",
    "Jurisdictions",
    "Kyc",
    "News",
    "OffshoreJurisdictions",
    "OffshoreLeaks",
    "Reports",
    "RuleSets",
    "Rules",
    "Sanctions",
    "SectorRegistries",
]
