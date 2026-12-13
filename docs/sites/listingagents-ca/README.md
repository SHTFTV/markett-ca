# ListingAgents.ca source of truth

The owner-confirmed requirements are in [site-sot.json](site-sot.json). This site remains the active work item; RealEstateAssessments.ca is deferred.

## Approved rules

- Abbotsford has 5,800 substantive guide words, 21 neighbourhood comparisons, Raphaelle Beaudoin’s real portrait, and the exact wording “What are we listing?”.
- The editorial program contains 16 original articles with 2,000 main-body words each, plus separate FAQs, primary sources and contextual links.
- The homepage shows four article cards on desktop. Core resources are the listing-agent role guide, seller guide, find-an-agent page, permanent legacy library and realtor directory.
- One featured listing-agent partner per city, at CAD $10/month per 100,000 city residents. Confirm population, city boundary and the locked monthly rate at enrolment. Abbotsford is assigned to Raphaelle, the only current featured realtor.
- The separate Abbotsford.io townhouse article is part of the approved request.

## Verified December 13 release

The [release receipt](releases/2026-12-13.json) records the actual deployments, URLs, counts, native build, live checks, browser checks and recovery archive.

Four new articles are live; twelve are scheduled for Tuesdays and Fridays through January 22, 2027, in America/Los_Angeles. Future article bodies stay out of public output, RSS, sitemap and the homepage until due. The existing comparable-sales article and established site routes are preserved.

One finite task is enabled: **Publish ListingAgents articles**, ID `Automation_e94017b57af4819182b8e99e59c95751`. Its next run is December 15, 2026, around 8 a.m. Pacific. [publisher.json](publisher.json) contains the saved prompt and complete schedule. The first scheduled run has not yet occurred. Do not add a duplicate publisher.

ListingAgents production: `dpl_HJukr3qBcfa8Z94wRRxtGTwUEenV`. Vercel project `prj_AbSoo6cixOy9lwDNiCyeOUPPC5Es`, team `team_kTW4N3LZceZMmT95CWJpgwhM`. Preserve the complete current file source tree and explicit build settings when releasing due posts; do not redeploy with deploymentId alone.

The Abbotsford.io companion is live at https://abbotsford.io/resources/abbotsford-townhouse-listing-preparation, committed to SHTFTV/abbotsford.io at `0278478fd6a725532396b68148421bb60a3adde4`.

A saved portable recovery archive rebuilds all 61 production output files with matching hashes. Its exact file ID and checksum are in the release receipt. This record covers the requested content release and configured finite publishing program; it does not claim unrelated portfolio automation has been verified.
