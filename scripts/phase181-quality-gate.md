# SolQvia quality gate (Phase181-8.4)

The read-only GitHub Actions workflow `SolQvia static quality gate` checks each push on the recovery branch and main (once the workflow is merged into main), and pull requests targeting main. It does not publish the site, change repository files, request indexing, or grant production release approval.

## Recovery baseline

- 802 sitemap URLs; 1,720 tracked HTML pages; 918 noindex pages.
- No hard static findings, missing anchor or breadcrumb findings, or duplicate titles/descriptions.
- Phase181-9.1 reconciled all 28 English pages with their existing Japanese counterparts and removed 82 placeholder occurrences. The static review baseline is now zero; any new review finding fails the check. This is not a guarantee of complete translation quality or factual freshness.
- The SC-51B template carry-over detector checks all tracked HTML and the known 130-page device article cohort. A newly detected candidate must be reviewed rather than automatically removed. Genuine comparison links require contextual review; the gate does not establish general factual accuracy.
- The existing five-record purchase-flow synchronization check must produce no changes (515 total, 331 high priority).

Intentional expansions, deletions, index policy changes or device record revisions require a reviewed update to the applicable expected counts and baselines. Do not merely lower the checks to conceal regressions. Full content/translation review, real browser interaction, external links, and production indexing remain separate release criteria.

The workflow uses read-only repository permissions and never runs the one-shot repair workflows. Their branch-scoped repair scripts remain as historical, reproducible repair evidence; they must not be used as general publishing automation. Repository branch protection or required-check policy has not been changed by this commit.
