# MenuBuilder marketing pages

- [x] Add landing, pricing and setup request pages to the community site, navigation and sitemap.
- [x] Add a dedicated email request function and validation tests. Keep directory submissions separate.
- [x] Verify the build, type checks, 124 unit tests and browser layouts from 320 to 1440 px. Playwright covered mocked failure and retry.
- [x] Confirm the $19 monthly per-location rate for the first paid year after 60 days free (owner, 2026-12-25).
- [x] Deploy menu-builder-request and check its email settings exist. Two test requests were accepted by the email service (2026-12-25). The live /menus/r/hearth-and-table demo answers.
- [x] Code review: price wording on the older restaurant pages, privacy policy, reply address, subject and error logging corrected; approved.
- [x] Test emails arrived in the team mailbox (owner, 2026-12-25).
- [x] Owner approved publishing the pages (2026-12-25).
- [x] Rate limiting for the public form functions, with tests for the handlers (branch review/phase1-readiness; migration applied by the owner and the four functions deployed on 2026-12-27; the live limit answered 429 on the sixth request, also with forged addresses).

## Public site review · 2026-12-25

- [x] Review the live homepage, directory, recalls, restaurant offer, pricing, signup and Hearth & Table demo. Check multiple selections, dish details, modifications and clearing filters.
- [x] Add a homepage link to MenuBuilder alongside free participation, label the directory consistently with its launch status and explain pre-visit menu use, kitchen review and opt-in pricing. Local only.
- [x] Verify 124 unit tests, type checking, lint (8 warnings), content checks, Vite build and Playwright navigation from 320 to 1440 px, including mocked request failure and retry. The sandbox blocked the tsx CLI pipe. Running the sitemap script via node --import tsx skipped remote restaurant data. Regenerate with network access before release.
- [x] Separate menu app follow-up: demo-only link back to restaurant setup, grouping by status explained, coverage beyond the nine US filters clarified (menu app branch review/phase1-integrated; the live demo still has to be uploaded).
- [x] Commit the reviewed community changes (branch review/phase1-readiness, not pushed).

## Phase 1 readiness · branch review/phase1-readiness · 2026-12-25

- [x] MenuBuilder pages: own header, comparison with a PDF menu, who does what, guest demo with QR code, closing call to action, measurement of the five signup steps.
- [x] Search: page titles and descriptions in the HTML, one address per page, 292 dead recall addresses out of the sitemap.
- [x] Paid offer kept off pages families browse. Privacy policy matches what the site does.
- [x] Repeat survey submissions can no longer overwrite a listing. They are held for review.
- [x] Release the form migration and functions (2026-12-27). A repeat survey submission was not tried on the live site.
- [ ] Release the website.
- [ ] Confirmation email to the restaurant after a MenuBuilder setup request (branch feat/request-confirmation-email; owner approved deploying the function and the website on 2026-12-27).
- [ ] Copy newsletter signups to MailerLite, or confirm that it is done by hand.
- [ ] Turn off "Page changes based on browser history events" in GA4 if page views are counted twice.
- [ ] Later: load recalls separately from the main bundle, a page per recall, a real 404 status, an admin page for held changes, deploy checks beyond the homepage.

## Front page and recall accuracy · 2027-01-01 (branch fix/front-page-2027-01-01)

- [x] Returning visitors saw the site as it was on their last visit, recalls included. Pages now come from the network first. The saved copy still answers offline, after 4 seconds or on a server error.
- [x] Recall tags: a product's name no longer counts as an undeclared allergen. 21 records corrected, including a USDA alert tagged milk that was for egg.
- [x] Remove a sample recall and an antibiotic recall of milk from the published list. Two dead CFIA links repaired.
- [x] Recalls also cover mustard, sulfites, barley and rye (owner, 2027-01-01). Every openFDA allergen recall reported since February 2026 is now on file: 130 added (22 for the new causes, 108 from before the importer started or over its old limit of 100 per run, now 1,000). Hubs, guides and menus are unchanged.
- [x] Homepage: latest recalls after the opening section, restaurant invitation lower, directory card added, news excerpts cleaned.
- [ ] Release (needs the owner's approval: pushing main deploys).
