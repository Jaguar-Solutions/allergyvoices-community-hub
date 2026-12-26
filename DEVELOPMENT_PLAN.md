# MenuBuilder marketing pages

- [x] Add landing, pricing and setup request pages to the community site, navigation and sitemap.
- [x] Add a dedicated email request function and validation tests. Keep directory submissions separate.
- [x] Verify the build, type checks, 124 unit tests and browser layouts from 320 to 1440 px. Playwright covered mocked failure and retry.
- [x] Confirm the $19 monthly per-location rate for the first paid year after 60 days free (owner, 2026-12-25).
- [x] Deploy menu-builder-request and check its email settings exist. Two test requests were accepted by the email service (2026-12-25). The live /menus/r/hearth-and-table demo answers.
- [x] Code review: price wording on the older restaurant pages, privacy policy, reply address, subject and error logging corrected; approved.
- [x] Test emails arrived in the team mailbox (owner, 2026-12-25).
- [x] Owner approved publishing the pages (2026-12-25).
- [ ] Later: rate limiting for the public form functions, and committed tests for the handler and the form's failure path.

## Public site review · 2026-12-25

- [x] Review the live homepage, directory, recalls, restaurant offer, pricing, signup and Hearth & Table demo. Check multiple selections, dish details, modifications and clearing filters.
- [x] Add a homepage link to MenuBuilder alongside free participation, label the directory consistently with its launch status and explain pre-visit menu use, kitchen review and opt-in pricing. Local only.
- [x] Verify 124 unit tests, type checking, lint (8 warnings), content checks, Vite build and Playwright navigation from 320 to 1440 px, including mocked request failure and retry. The sandbox blocked the tsx CLI pipe. Running the sitemap script via node --import tsx skipped remote restaurant data. Regenerate with network access before release.
- [ ] Separate menu app follow-up: add a demo-only link back to restaurant setup, explain that all dishes remain grouped by status and clarify coverage beyond the nine US filters.
- [x] Commit the reviewed community changes (branch review/phase1-readiness, not pushed).
