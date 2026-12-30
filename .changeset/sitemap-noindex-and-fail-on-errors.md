---
'seoforge': minor
---

The audit now flags a page that sits in the sitemap while the page itself asks
crawlers to drop it, and `seoforge audit --fail-on-errors` exits 1 on any
error-level finding, so a CI job can gate on the audit without keeping a
baseline file.
