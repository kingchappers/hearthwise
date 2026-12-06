# CloudFront and S3 front door

*   **Author:** kingchappers
*   **Status:** Proposed (not yet reviewed by an independent Goldfish pass)
*   **Date:** 2026-12-06
*   **Brief:** `docs/designs/cloudfront-frontdoor-concepts-brief.md`

--------------------------------------------------------------------------------

## Overview

Serve the built app from a private S3 bucket through one CloudFront distribution, and send `/api/*` from the same distribution to the existing API Gateway. The static Lambda, its `$default` route and the API Gateway custom domain go away. The browser still sees one hostname (`hearthwise.scgrid.xyz`), so there is still no CORS. The change ships in three phases so that a CNAME flip, by hand, is the only moment the site's address changes, and flipping it back is the rollback.

## The Problem

People intermittently see `{"message":"Service Unavailable"}` instead of the app, mostly on iOS. The cause is measured, not guessed:

*   Every file the app loads (`index.html`, about 92 files under `assets/`) is a separate invocation of the static Lambda (`src/static/handler.ts`) behind API Gateway.
*   The AWS account allows 10 concurrent Lambda executions in `eu-west-2`, shared by every function in the account, including the sibling apps.
*   A page load, or the service worker's precache after an update (`app/sw.ts`), asks for dozens of files at once. Anything past the limit is throttled and API Gateway answers 503. In the last 7 days the static Lambda was throttled 391 times; the API Lambda 0 times. The API Gateway access log shows the 503s on the `$default` route, in bursts inside one second.
*   If the throttled request is the HTML document, the person sees the bare JSON message.

A quota increase to 1,001 is requested and pending. It should stop the 503s, but it leaves static files running through a function that has to start, and leaves the limit shared with other apps. Static files do not need to run code.

## Goals

*   No app file (HTML, JS, CSS, images, manifest, service worker, `config.json`) is served by Lambda or counts against Lambda concurrency.
*   The browser keeps one origin: pages and `/api/*` on `https://hearthwise.scgrid.xyz`. No CORS grant is added.
*   Behaviour the app relies on is unchanged: cache rules (hashed assets immutable, HTML and service worker revalidated), the four security headers, the Content-Security-Policy in Report-Only mode, deep links answered with the app shell, a missing file with an extension answered 404, `/config.json` fresh.
*   Invite links and the origin check keep working behind CloudFront.
*   The site address changes at one manual step, and it can be reversed by changing the CNAME back, until phase 3.
*   Cost stays inside CloudFront's always-free allowance (1 TB out, 10 million requests, 2 million function calls a month).
*   Every new AWS resource name starts with `hearthwise`, nothing touches the sibling apps' resources, and the deploy role stays narrowly scoped.

## Non-Goals

*   No change to the API, the data table, authentication, or the push Lambda.
*   No fix for the API Lambda sharing the account concurrency limit. The quota request stays open for that.
*   No WAF, no access-log bucket, no custom error pages.
*   No support for running without a custom domain once phase 2 is done. `APP_DOMAIN` is required for the CloudFront setup (during phase 1 the distribution is reachable at its `*.cloudfront.net` address for checking only).
*   No change to the container (`container/`) or the browser demo (Cloudflare Pages). They keep using `createStaticHandler`.
*   No hiding of the `execute-api` URL. CloudFront needs it as the origin, and every API route checks the sign-in token itself.

## Open Questions

*   **Is the plan guard enough?** Proposed: add `aws_s3_bucket` and `aws_cloudfront_distribution` to `check-plan.mjs`'s protected types, with the same one-deploy override. Confirm during phase 1.
*   **Tag scoping of CloudFront and S3 permissions.** It cannot be proven until a real apply (the same caveat `docs/DECISIONS.md` records for other services). Phase 1 includes a deliberate first apply to find out; if a statement is too narrow, the apply fails and nothing is changed.
*   **Is a 30-day retention of old hashed files long enough?** It covers a tab left open for weeks. Change `PRUNE_AFTER_DAYS` in `scripts/deploy-site.mjs` if a longer tail is wanted.

## Critical User Journeys (CUJs)

### CUJ 1: Opening the app on a phone

*   **Given**: a phone with no saved copy of the app, and the account's Lambda concurrency fully used by other apps.
*   **When**: the person opens `https://hearthwise.scgrid.xyz`.
*   **Then**: `index.html` and every asset come from CloudFront (the edge on a hit, S3 on a miss). No request reaches Lambda until the app calls `/api/*`. The person sees the app, never the JSON message.

### CUJ 2: Following a deep link and an invite link

*   **Given**: a signed-out person with an invite link `https://hearthwise.scgrid.xyz/join#...`.
*   **When**: they open it.
*   **Then**: CloudFront answers `/join` with `index.html` (status 200), the app starts, and the invite works. A newly created invite link names `hearthwise.scgrid.xyz`, never an `execute-api` address.

### CUJ 3: Publishing a new version

*   **Given**: a push to `main` that changes the app.
*   **When**: the deploy job runs.
*   **Then**: the build's hashed assets reach S3 first, then `index.html`, `sw.js`, the manifest and `config.json`, and then the cache is cleared. A person with the old version open can still fetch the old hashed files for 30 days. An installed service worker updates on its normal cycle.

### CUJ 4: A missing file and an API error

*   **Given**: the live site.
*   **When**: someone requests `/assets/nothing.js`, or the API answers a real 404 for `/api/hh/tasks/xyz`.
*   **Then**: the first is a 404. The second reaches the browser exactly as the API sent it (JSON, 404), not as the app shell.

### CUJ 5: Cutover and rollback

*   **Given**: phase 1 is deployed and checked.
*   **When**: the author changes the `hearthwise.scgrid.xyz` CNAME to the CloudFront address.
*   **Then**: the site is served from CloudFront. If anything is wrong, changing the CNAME back to the API Gateway custom domain restores the old setup, because the static Lambda and the API Gateway domain still exist until phase 3.

## Technical Plan (Architecture)

```text
Browser ──► hearthwise.scgrid.xyz (CNAME, DNS held outside AWS)
              │
              ▼
        CloudFront distribution (PriceClass_100, HTTP/2 and 3, TLS 1.2+)
              │
   ┌──────────┴───────────────────────────────┐
   │ default behaviour                        │ /api/*  (all 7 methods)
   │  viewer-request function: app shell      │  CachingDisabled
   │  response-headers policy: 4 headers      │  origin request policy:
   │   + CSP (Report-Only)                    │   AllViewerExceptHostHeader
   │  cache policy: honour origin headers     │  no custom error responses
   ▼                                          ▼
 Private S3 bucket (OAC)                API Gateway $default stage
 hearthwise-site-<suffix>               ► hearthwise-api Lambda
```

### The distribution

*   **Origins.** S3 bucket through origin access control (no public bucket, no website endpoint). API Gateway at its `execute-api` host, HTTPS only, no origin path (the stage is `$default`), read timeout 30 seconds to match the API Lambda's timeout.
*   **Default behaviour (S3).** GET and HEAD only. A custom cache policy with minimum TTL 0, default TTL 0 and maximum TTL one year, so the `Cache-Control` set on each uploaded object decides (the managed "CachingOptimized" policy has a 1-second minimum that would override `no-cache`). Compression on. Redirect HTTP to HTTPS.
*   **`/api/*` behaviour.** Allows GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE (the API uses PATCH; `api-lambda.tf` records the earlier problem from a missing PATCH route). The managed `CachingDisabled` cache policy. The managed `AllViewerExceptHostHeader` origin request policy, which forwards `Authorization`, `Origin`, query strings and cookies but replaces `Host` with the origin's own (API Gateway rejects a foreign `Host`). No custom error responses anywhere on the distribution, so API 4xx and 5xx pass through unchanged.
*   **Single-page-app fallback.** A CloudFront Function on the default behaviour only (viewer-request). It rewrites the request path: a path ending in `/` gets `index.html` appended; a path whose last segment has no `.` becomes `/index.html`; a path with an extension is left alone. A missing file with an extension then hits S3 as a missing key. The bucket policy grants the distribution `s3:ListBucket` as well as `s3:GetObject`, so S3 answers a missing key with a real 404 instead of 403. (Without list permission S3 hides missing keys behind 403, and the only fix would be a distribution-wide custom error response, which would also rewrite API errors.) `src/static/__tests__/handler.test.ts` is the specification the function is tested against.
*   **Headers.** One response headers policy on the default behaviour: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy-Report-Only` as a custom header. The policy value is computed at build time (below), not written twice. One change from today: the policy goes on every default-behaviour response, not only HTML. In Report-Only mode this blocks nothing, and it is recorded in `docs/DECISIONS.md`.
*   **Certificate.** A new `aws_acm_certificate` in `us-east-1` (provider alias), validated by DNS, tagged `Application = hearthwise`. The existing regional certificate for the API Gateway custom domain is left untouched until phase 3, so rollback is possible.

### The certificate does not block the apply

`aws_acm_certificate_validation` would hold an apply until DNS is added, and the deploy job stops after 15 minutes. So the distribution does not depend on it. A variable `cdn_domain_ready` (a repository variable `CDN_DOMAIN_READY`, default `false`) decides:

*   `false`: the distribution uses CloudFront's default certificate and has no alias. It is reachable at `*.cloudfront.net`. The certificate is created and its validation CNAME is printed as an output.
*   `true`: the distribution gets the alias `hearthwise.scgrid.xyz` and the new certificate. If the certificate is not issued yet, CloudFront refuses the update within seconds and the apply fails without changing anything else.

### Real client address

`api-handler.ts` forwards `requestContext.http.sourceIp`. Behind CloudFront that is an edge address. A search of the code finds one consumer, the local sign-in's rate limit, which only the container uses (it reads the address itself in `container/adapter.ts`). The Lambda path has no consumer, so nothing changes. If one is added later it must read `x-forwarded-for`, as the container adapter does.

### Invite links and the origin check

`src/api/households.ts` (`linkOrigin`) uses `APP_ORIGIN`, otherwise the `Host` header. Behind CloudFront the `Host` the Lambda sees is the `execute-api` name. The API Lambda gets `APP_ORIGIN = https://<app_domain>` from OpenTofu whenever `app_domain` is set. The cookie origin check in `src/auth/cookies.ts` is for the container's local sign-in; the Lambda uses bearer tokens. A test pins that the Lambda's auth path does not call it.

### Security headers and the Content-Security-Policy, one source

`scripts/build-static-handler.cjs` already compiles `src/static/handler.ts` and writes `csp.json`. It will also call the compiled `buildCsp` on the built `index.html` and write `build/csp-report-only.txt` (outside `build/client`, so it is never uploaded). OpenTofu reads it with `try(trimspace(file(...)), "")`, so `tofu validate` passes without a build. The headers policy resource has a `precondition` that the value is not empty, so `tofu plan` fails with a clear message if a build skipped the file. The inline-script hashes therefore come from the same function the container uses. During a deploy the headers policy and the new `index.html` land in different steps; with Report-Only the gap blocks nothing.

### Uploading and cache rules

S3 stores one `Cache-Control` per object, so the deploy sets it explicitly. `scripts/deploy-site.mjs` (new, unit-tested like `check-plan.mjs`) reads the build folder, decides each file's key, `Cache-Control` and `Content-Type`, and uploads with the AWS CLI:

| Path | Cache-Control |
| :--- | :--- |
| `assets/*` | `public, max-age=31536000, immutable` |
| `icons/*`, `about/*` | `public, max-age=86400` |
| everything else (`index.html`, `sw.js`, `manifest.webmanifest`, `config.json`, favicons, `splash/*`) | `no-cache` |

`index.js` (the compiled Lambda handler) and `csp.json` are not uploaded. `.js`, `.json`, `.svg` and `.webmanifest` get explicit content types.

*   **Order.** Everything under `assets/` first, then the rest, then one invalidation of `/*` (one path, inside the free 1,000 a month), then `aws cloudfront wait invalidation-completed`.
*   **Old files are kept for 30 days, and the live build is never aged out.** Open tabs and installed service workers still ask for old hashed files. After the live checks pass, the deploy deletes files that the current build does not have and that are over 30 days old (`planPrune`). It never deletes a file the current build has, whatever its age, and deletes nothing if the current build is empty. There is deliberately no age rule on the bucket: an expiry rule would delete the live site after a month with no deploy (found in review).
*   **Smoke check after upload.** `deploy-site.mjs` ends with checks against the live address: HTML has the headers and the Content-Security-Policy, a deep link returns 200 HTML, `/assets/<missing>.js` returns 404, `/api/nope` returns JSON 404, `config.json` is `no-cache` and contains no private key.

### Deploy role

`infra/initialSetup` (applied by hand once) gains narrowly scoped statements:

*   **S3**, on the one bucket and its objects, by name (`hearthwise-site-*`): create, configure (policy, public-access block, lifecycle, encryption, tagging) and put and list objects. A bucket policy is the one S3 action that can widen access, so a guard test asserts the public-access block exists in the same stack.
*   **CloudFront distributions**: created only with `CreateDistributionWithTags` and `aws:RequestTag/Application = hearthwise`; updated, invalidated and deleted only when the distribution carries that tag. Distribution ARNs are generated, so tags are the only handle. This scoping is unproven until the first apply; recorded in `docs/DECISIONS.md`.
*   **CloudFront functions** are scoped by name (`function/hearthwise-*`), the one CloudFront resource whose ARN has a name.
*   **Known limit**: cache policies, response headers policies and origin access controls cannot be tagged and their ARNs are generated, so the role can change another app's. They only shape caching and headers. Recorded in `docs/DECISIONS.md`.
*   **ACM and SNS** in `us-east-1`: the certificate rules and the topic rule are repeated for that region (CloudFront needs its certificate there, and an alarm can only notify a topic in its own region).
*   **CloudWatch alarms** named `hearthwise-*` in both regions.
*   **Second policy.** One IAM managed policy holds 6,144 characters and the first is at 6,111, so these statements are a second policy (`hearthwise-github-actions-frontdoor-policy`) attached to the same role. Checked with a saved plan: 4,572 characters.
*   Nothing like `s3:*` or `cloudfront:*`. Nothing that touches a bucket or distribution without the app's name or tag.

`src/infra/__tests__/infraGuards.test.ts` gets new cases: no wildcard S3 or CloudFront actions, tag conditions present, new resource names start with `hearthwise`, the bucket has a public-access block, no distribution or bucket resource in `infra/initialSetup`.

### Observability

*   A CloudWatch alarm for the distribution's 5xx error rate and one for the API's 5xx and throttle counts, sent to the existing alerts topic (`alerts.tf`). CloudFront metrics live in `us-east-1`, so that alarm uses the alias provider; the notification still goes to the topic in `eu-west-2` by ARN. A static-site outage is otherwise invisible now that there are no Lambda logs. If a topic in another region cannot be a target of a `us-east-1` alarm, the design adds a small `hearthwise-alerts-cdn` topic in `us-east-1` that forwards to the same subscribers, and records it.
*   The API access log already records `requestId`; no change is needed to follow a request.

### Phases

1.  **Add alongside.** Provider alias, bucket, origin access control, policies, function, distribution (default certificate), certificate, `APP_ORIGIN` on the API Lambda, deploy script, deploy-role statements, guard updates, alarms. The static Lambda, `$default` route and API custom domain stay. The deploy job uploads to S3. Check at `*.cloudfront.net`: the app loads, sign-in works, an invite link is correct, offline works after install, the smoke checks pass. Then add the validation CNAME and set `CDN_DOMAIN_READY=true`; the next deploy attaches the alias and certificate. Check with `curl --resolve` before touching DNS.
2.  **Cutover, by hand.** Lower the CNAME's TTL a day ahead. Change `hearthwise.scgrid.xyz` to the CloudFront address. Watch the alarms and the `docs/MANUAL-CHECKS.md` items (including a real iPhone). Rollback: change the CNAME back. Keep this state for at least a week.
3.  **Remove.** One later change, with `ALLOW_DESTRUCTIVE_DEPLOY=true` for that one deploy: delete the static Lambda, its role and log group, the `$default` route and integration, the Lambda permission, the API Gateway custom domain, mapping and certificate. The CloudFront validation CNAME stays in DNS permanently (ACM renewal needs it). `check-plan.mjs` and its tests, `CLAUDE.md`, `DEPLOYMENT.md` and `docs/DECISIONS.md` are updated in this phase.

## Alternatives Considered

### Alternative A: Quota increase alone

*   **Pros**: Free, already requested, no code.
*   **Cons**: Static files still run on Lambda and compete with other apps for the shared limit; a cold start is paid per asset.
*   **Reason for Rejection**: Rejected by author: kept as a parallel step, not the fix. The author chose to remove static files from Lambda.

### Alternative B: CloudFront in front of API Gateway only

*   **Pros**: No S3, no deploy-role change, `handler.ts` and its headers untouched. Caches hashed assets at the edge.
*   **Cons**: HTML and the service worker (`no-cache`) still invoke the Lambda every time; a cache miss still spends concurrency.
*   **Reason for Rejection**: Rejected by author: chose the full S3 design.

### Alternative C: Lambda function URL behind CloudFront

*   **Pros**: Keeps the header and Content-Security-Policy logic in code.
*   **Cons**: Still Lambda per cache miss, adds a second public endpoint, and still shares the concurrency limit.
*   **Reason for Rejection**: Rejected by author: does not remove Lambda from the static path.

### Alternative D: Reserved concurrency for the static Lambda

*   **Pros**: One setting.
*   **Cons**: Needs 10 unreserved executions, so it is impossible at the current limit and would only change who gets throttled.
*   **Reason for Rejection**: Rejected by author: not possible at limit 10.

### Alternative E: Distribution-wide custom error response for the app shell

*   **Pros**: A common recipe, no function to write.
*   **Cons**: Turns real `/api/*` 403 and 404 responses into `index.html` with status 200.
*   **Reason for Rejection**: Rejected by author: breaks the API's error answers. A function on the S3 behaviour does the job without touching `/api/*`.

### Alternative F: S3 static website hosting endpoint

*   **Pros**: Built-in index and error documents.
*   **Cons**: The bucket must be public and the endpoint is HTTP only.
*   **Reason for Rejection**: Rejected by author: the bucket stays private behind origin access control.

## Non-Functional Requirements

*   **Security.** Bucket private, public-access block on, reachable only by the distribution. Same four security headers and Report-Only policy as today. `config.json` contains public values only (the smoke check looks for private keys). The `execute-api` URL stays reachable; its routes check the token.
*   **Performance.** Static files come from the edge. API calls add one hop through CloudFront with caching off.
*   **Cost.** Inside the always-free tier: CloudFront (1 TB, 10 million requests, 2 million function calls), S3 storage of a few megabytes, free ACM certificate. API Gateway's per-request charge falls because static requests leave it. `PriceClass_100`, no logging bucket, no WAF. Prices were checked on AWS's pages on 2026-12-06 except API Gateway's London rate, which was not found.
*   **Rollout and rollback.** Phases above. Until phase 3, the CNAME is the rollback. After phase 3, rollback is a revert and a redeploy.

### Additional Resources

*   `docs/designs/cloudfront-frontdoor-concepts-brief.md`, the review of this concept by six reviewers.
*   `src/static/handler.ts`, `src/static/__tests__/handler.test.ts`, `scripts/build-static-handler.cjs`, `infra/lambda.tf`, `infra/api-lambda.tf`, `infra/initialSetup/main.tf`, `scripts/check-plan.mjs`, `.github/workflows/yarnBuild.yml`, `docs/DECISIONS.md`.

### Future Improvements

*   **Third copy of the policy builder.** `scripts/check-demo-build.mjs` repeats the policy logic. Fold it into the one shared function.
*   **Move the API Lambda off the shared limit** once the quota increase is confirmed.
*   **Origin secret header** so the `execute-api` address answers only through CloudFront.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `infra/cdn.tf` (Create)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: `aws_s3_bucket` (`hearthwise-site-<account suffix>`, tagged), `aws_s3_bucket_public_access_block` (all four on), server-side encryption, `aws_s3_bucket_lifecycle_configuration` (abort stalled uploads only; no age expiry), `aws_s3_bucket_policy` (`s3:GetObject` and `s3:ListBucket` for the distribution only, `aws:SourceArn` condition). `aws_cloudfront_origin_access_control`. Cache policy (min 0, default 0, max one year, compression). `aws_cloudfront_response_headers_policy` with the four headers and the Report-Only policy from `local.csp`, with the non-empty `precondition`. `aws_cloudfront_function` (app shell, `cloudfront-js-2.0`, source in `infra/cdn/app-shell.js`). `aws_cloudfront_distribution` with the two origins and behaviours described above, `price_class = "PriceClass_100"`, alias and certificate chosen by `var.cdn_domain_ready`. Outputs: `site_bucket`, `distribution_id`, `distribution_domain`, `cdn_validation_cname`.

#### 2. `infra/cdn/app-shell.js` (Create)

*   **Type / Scope**: CloudFront Function source.
*   **Proposed Changes**: viewer-request rewrite as specified: paths ending in `/` get `index.html`, extensionless paths become `/index.html`, paths with an extension pass through unchanged. Edge cases pinned by tests: encoded characters, double slashes, query strings (untouched), very long paths.

#### 3. `infra/domain.tf` (Create)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: the CloudFront certificate in `us-east-1` (tagged `Application`, `create_before_destroy`) and the validation record output. No `aws_acm_certificate_validation` (see "The certificate does not block the apply").

#### 4. `infra/main.tf` (Modify)

*   **Type / Scope**: OpenTofu providers.
*   **Proposed Changes**: declare `provider "aws" { alias = "us_east_1" }` with the same region-independent settings and default tags as the default provider.

#### 5. `infra/variables.tf` (Modify)

*   **Type / Scope**: OpenTofu variables.
*   **Proposed Changes**: add `cdn_domain_ready` (bool, default `false`), with a validation that `app_domain` is non-empty when it is true.

#### 6. `infra/api-lambda.tf` (Modify)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: set `APP_ORIGIN` to `https://${var.app_domain}` when `app_domain` is non-empty. Update the comment on the PATCH route that mentions the static Lambda (phase 3).

#### 7. `infra/lambda.tf` (Modify)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: phase 1 changes only the CORS comment. Phase 3 removes the static function, `archive_file`, integration, `$default` route, Lambda permission, custom domain, mapping and regional certificate, and keeps the API Gateway, its stage and the access log group.

#### 8. `infra/logs.tf` (Modify, phase 3)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: remove the static Lambda log group.

#### 9. `infra/alerts.tf` (Modify)

*   **Type / Scope**: OpenTofu.
*   **Proposed Changes**: alarms for the distribution's 5xx rate (via the `us_east_1` provider, with the forwarding topic if needed) and for API 5xx and throttle counts, targeting the existing alerts topic.

#### 10. `infra/initialSetup/main.tf` (Modify)

*   **Type / Scope**: OpenTofu, applied by hand first.
*   **Proposed Changes**: the S3, CloudFront and `us-east-1` ACM statements described under "Deploy role".

#### 11. `scripts/build-static-handler.cjs` (Modify)

*   **Type / Scope**: build script.
*   **Proposed Changes**: after compiling, call `buildCsp` on `build/client/index.html` with the Auth0 domain and write `build/csp-report-only.txt`. Keep writing `csp.json`, `config.json` and `index.js` (the container and demo still use them).

#### 12. `scripts/deploy-site.mjs` and `scripts/deploy-site.d.mts` (Create)

*   **Type / Scope**: deploy tool and its type declarations (matching `check-plan.mjs`).
*   **Proposed Changes**: pure `planUploads(files)` (key, cache control, content type, order; skips `index.js` and `csp.json`), an uploader that runs `aws s3 cp` per file, the invalidation and wait, and the smoke checks. Reads the bucket, distribution id and live address from `tofu output -json`.

#### 13. `scripts/check-plan.mjs` (Modify)

*   **Type / Scope**: deploy guard.
*   **Proposed Changes**: add `aws_s3_bucket` and `aws_cloudfront_distribution` to the protected types. Keep the certificate, domain and mapping entries. The phase 3 deploy uses the existing `ALLOW_DESTRUCTIVE_DEPLOY` override.

#### 14. `.github/workflows/yarnBuild.yml` (Modify)

*   **Type / Scope**: CI.
*   **Proposed Changes**: pass `TF_VAR_cdn_domain_ready` from `vars.CDN_DOMAIN_READY`. After the apply step, run `node scripts/deploy-site.mjs`. The `tofu validate` step needs no build output, because of the `try(...)` read.

#### 15. Tests (Create/Modify)

*   `scripts/__tests__/deploySite.test.ts` (Create): `planUploads` assigns the right cache control and content type per path, orders `assets/` first, skips `index.js` and `csp.json`.
*   `src/infra/__tests__/appShellFunction.test.ts` (Create): runs `infra/cdn/app-shell.js` against the cases in `src/static/__tests__/handler.test.ts`.
*   `src/infra/__tests__/infraGuards.test.ts` (Modify): replace the hardcoded `lambda_role` and section-slicing checks that break when `lambda.tf` shrinks; add the S3, CloudFront and ACM scoping guards, the public-access-block guard, the `hearthwise` naming rule for new files, and a workflow check that the deploy script runs after the apply.
*   `scripts/__tests__/checkPlan.test.ts` (Modify): cases for the new protected types.
*   `src/api/__tests__/households.test.ts` (Modify): the invite link uses `APP_ORIGIN` (exists); add a case that the Lambda's auth path never reaches the cookie origin check.

#### 16. Docs (Modify)

*   `docs/DECISIONS.md`: dated entry for the move, the Content-Security-Policy now on all default-behaviour responses, the tag-scoping caveat, the public `execute-api` address, and amendments to the certificate, accepted-risk and protected-resource entries.
*   `CLAUDE.md`: the build line, the Static Lambda bullet, the plan-guard list.
*   `DEPLOYMENT.md` (there is no `infra/README.md`): the cutover runbook (numbered steps from "Phases"), `APP_DOMAIN` and `CDN_DOMAIN_READY`.
*   `docs/MANUAL-CHECKS.md`: iPhone Safari check, `curl -I` checks, install and offline check, invite link check.
*   `docs/designs/cloudfront-frontdoor.md`: the final form of this design.

### Verification Plan

*   **Compilation/Build**: `yarn build` (produces `build/csp-report-only.txt`); `tofu fmt -check -recursive infra`; `tofu validate` in `infra` and `infra/initialSetup`.
*   **Unit Tests**: `yarn test` (includes the new function, deploy-planner, plan-guard and infra-guard tests).
*   **Static Analysis & Linting**: `yarn typecheck`.
*   **E2E/Integration**: after phase 1, at the `*.cloudfront.net` address: the deploy smoke checks, then by hand a sign-in, an invite link, an install and an offline reload. After the alias is attached, the same through `curl --resolve`. After the CNAME flip, the real-phone checks in `docs/MANUAL-CHECKS.md` on iPhone Safari and one other iOS browser. Confirm in CloudWatch that static-Lambda invocations drop to zero and that no throttles or 5xx appear for a week before phase 3.

--------------------------------------------------------------------------------

*Drafted with EGM*
