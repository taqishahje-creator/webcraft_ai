# WebCraft AI Testing Report

**Execution date:** 2026-12-10  
**Environment:** Node.js 26.13.0; npm; local HTTP server using the mock AI provider and in-memory database  
**Result:** 27 top-level automated tests passed; 0 failed. TypeScript typecheck passed.

## Test approach

- **Black-box:** Exercise the running HTTP API through requests and assert externally observable status codes, response bodies, cookies, rendered output, and lifecycle behavior.
- **White-box:** Exercise service, parser, router, builder, validator, repository, renderer, and authentication behavior directly with fake collaborators and controlled inputs.
- **Regression:** Recheck input boundaries, parsing, version history, access control, and embed publication rules alongside the existing behavioral suite. No earlier release baseline was available for before/after comparison.

## Black-box cases

All cases below are automated in `tests/http.blackbox.test.ts`; they run against a fresh server process configured with test-only credentials, mock AI, and in-memory storage.

| ID | Scenario and expected result | Result |
|---|---|---|
| B01 | Health endpoint reports `ok`, mock AI, and in-memory storage. | PASS |
| B02 | Protected generation without a session returns 401. | PASS |
| B03 | Invalid login returns 401; valid login issues an HttpOnly cookie; session endpoint accepts it. | PASS |
| B04 | A too-short generation prompt returns 400/`VALIDATION`. | PASS |
| B05 | Valid form request returns a form specification, rendered preview, and usage data. | PASS |
| B06 | New account's template list is empty. | PASS |
| B07 | Invalid template specification returns 400. | PASS |
| B08 | Creating a valid template returns 201, trims its title, and starts private/unpublished. | PASS |
| B09 | Owner can request a rendered template preview. | PASS |
| B10 | Publishing exposes the template in the public forms catalog. | PASS |
| B11 | Published template is available through JSON embed and HTML embed endpoints. | PASS |
| B12 | Usage endpoint reports the generation's accumulated token and credit totals. | PASS |
| B13 | Owner can rename a template. | PASS |
| B14 | Unpublishing returns it to draft and makes embedding unavailable (403). | PASS |
| B15 | Owner can delete a template; fetching it afterward returns 404. | PASS |
| B16 | Logout expires the session cookie; protected usage endpoint returns 401. | PASS |
| B17 | Unknown route returns 404. | PASS |

## White-box cases

The existing `tests/patterns.test.ts` contains 22 passing tests:

| IDs | Coverage |
|---|---|
| W01–W04 | AI provider strategy; successful retry; retries exhausted; invalid prompts stop before provider invocation. |
| W05–W06 | Prompt builder required steps/assembly; template service persistence, snapshots, and private/public read permissions. |
| W07–W09 | Renderer registry coverage; unsafe theme/title validation; component-type inference. |
| W10–W12 | Mock generation across supported types; preservation of brand and starter context during refinement. |
| W13–W15 | Usage reporting, retry token accounting, and per-user aggregation. |
| W16–W18 | Generated page/component/form output, branded page rendering, and design starter preview completeness. |
| W19–W21 | Animation input sanitization and accessible hover behavior; theme token sanitization. |
| W22 | Admin authentication, case-normalized email, invalid credentials, token tampering, and expiration. |

## Regression cases

The four passing cases in `tests/regression.test.ts` cover:

| ID | Regression target |
|---|---|
| R01 | Prompt minimum and maximum length boundaries (4/5 and 2000/2001 characters). |
| R02 | Fenced JSON parsing and rejection of malformed/non-object model output. |
| R03 | Template title normalization, specification version snapshots, and non-owner update/delete denial. |
| R04 | Invalid or deleted-user sessions; private/unpublished embed denial; allowed-origin publication and unpublication transitions. |

## Commands and outcomes

| Command | Outcome |
|---|---|
| `npm test` | PASS — 27 tests, 0 failures |
| `npm run typecheck` | PASS — no TypeScript errors |

## Scope and limitations

Tests use the offline mock provider and in-memory database; they do not call Gemini, MongoDB, or external services. Production deployment, TLS, browser usability, and real-service failure behavior were not exercised. The repository has no configured coverage tool, so no line/branch coverage percentage is reported. `npm ci` also reported one critical dependency-audit finding; it was not investigated as part of this functional test run.
