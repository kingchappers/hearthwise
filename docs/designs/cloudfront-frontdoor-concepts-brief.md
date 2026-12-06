# Concepts Brief: CloudFront + S3 front door for hearthwise.scgrid.xyz

- **Author:** kingchappers
- **Date:** 2026-12-06
- **Mode:** BRAINSTORM
- **Reviewer status:** all six completed (design, codebase-details, zoom-out, comprehension, implementation-readiness, structural).

## 1. Concept

One CloudFront distribution in front of hearthwise.scgrid.xyz. Default behaviour serves the built SPA from a private S3 bucket (OAC). `/api/*` goes to the existing API Gateway HTTP API (same origin, no CORS). The static Lambda and the `$default` route are removed. A us-east-1 ACM cert replaces the API Gateway custom domain. DNS is external, so cert validation and the CNAME stay manual. Deploy syncs to S3 and invalidates `index.html` and `sw.js`. The deploy role gets narrow S3/CloudFront rights, recorded in `docs/DECISIONS.md`.

**Problem:** the static Lambda is throttled (account concurrency limit 10; 391 throttles in 7 days), so API Gateway returns 503 to iOS Safari. A quota increase to 1001 is pending.

## 2. Points all lenses agree on

- The direction fixes the stated problem: assets stop consuming Lambda concurrency.
- The SPA fallback must NOT be a distribution-wide custom error response (it would turn real `/api/*` 403/404s into `index.html` with 200). Use a viewer-request CloudFront Function on the default (S3) behaviour only: extensionless paths to `/index.html`, `/dir/` to `/dir/index.html`, a missing file with an extension stays a 404. `src/static/__tests__/handler.test.ts` is a ready spec. With OAC and no `s3:ListBucket`, S3 returns 403 for missing keys; grant ListBucket to the OAC principal if a real 404 matters.
- `/config.json` is written at build time, so serve it from S3 and drop the "forward to API" branch. Upload it `no-cache`; otherwise S3 sets no Cache-Control and CloudFront caches it 24h (stale Auth0 config; it is not covered by the two-path invalidation).
- The cutover needs a numbered runbook. DECISIONS.md:71 records that an earlier apply deleted the domain and the site stayed down until the CNAME was fixed.
- `src/static/handler.ts` and the build script stay: `container/server.ts` imports `createStaticHandler`. Only the Lambda wiring goes.

## 3. Objections and risks (prioritised)

### Blocker

1. **Is the full S3 move the smallest fix? (zoom-out, design)** In size order:
   - A. Quota increase alone (pending, free, app not in production).
   - B. CloudFront in front of API Gateway only, caching `/assets/*` and `/icons/*` from origin Cache-Control. `handler.ts`, CSP, `$default` untouched; no S3, no deploy-role change. Still needs the us-east-1 cert and manual DNS. Residual: no-cache HTML and sw.js still invoke the Lambda.
   - C. Lambda function URL behind CloudFront (keeps header logic).
   - D. Full S3 + OAC (this concept).
   Reserved concurrency does not work (needs 10 unreserved). Recommend staging: B first, S3 only if throttling persists. The author's stated direction is D; this is the main challenge to it.
2. **Invite links and origin check break behind CloudFront (codebase-details).** `src/api/households.ts:76-83` (`linkOrigin`) uses `APP_ORIGIN`, else the `Host` header. `infra/api-lambda.tf` does not set `APP_ORIGIN`, and Host to API Gateway will be the `execute-api` name, so invites would point at `https://<id>.execute-api…/join#…`. Set `APP_ORIGIN = https://${var.app_domain}` on the API Lambda (decide behaviour when `app_domain` is empty). `src/auth/cookies.ts` `originAllowed` compares Origin with Host; believed container-only (Lambda uses Auth0 bearer tokens), confirm no Lambda path reaches it.
3. **us-east-1 cert vs provider and IAM.** Root stack has one provider (eu-west-2); deploy-role ACM statements are region-scoped. Needs an `aws.us_east_1` alias and matching IAM keeping the Application tag condition. `aws_acm_certificate_validation` blocks the apply on manual DNS; the 15-minute CI timeout may be too short (distribution create is 5-15 min, validation can wait far longer).
4. **Plan guard collides with cutover.** `scripts/check-plan.mjs` `PROTECTED_TYPES` includes the cert, API Gateway domain and mapping, all deleted/replaced. Needs a documented one-deploy `ALLOW_DESTRUCTIVE_DEPLOY=true`, and updated protected types (add distribution, consider bucket) with `checkPlan.test.ts` cases. Decide `moved {}` vs replace vs a second cert resource (second is better for rollback).
5. **`/api/*` behaviour must be exact.** All seven methods (PATCH bit this project before, `api-lambda.tf:139`), CachingDisabled, origin request policy AllViewerExceptHostHeader (Host breaks execute-api) with Authorization, Origin and query strings forwarded, HTTPS-only origin, no origin path (stage is `$default`), read timeout >= 30s, no error-response mapping or 5xx custom errors.

### Major

6. **Client IP.** `api-handler.ts:20` forwards `requestContext.http.sourceIp`; behind CloudFront that is an edge IP, so any per-IP limit or log (API access log `$context.identity.sourceIp`) loses the user. Real IP is in `x-forwarded-for` / `CloudFront-Viewer-Address`; first XFF entry is spoofable. `container/adapter.ts:76` already handles this: reuse it, add a test. Consumer of `sourceIp` not confirmed; check.
7. **Headers and CSP home.** Response headers policy for the four security headers. CSP hashes the inline scripts of the built `index.html` plus the Auth0 domain, and is sent Report-Only on 200 HTML only. Options: build emits a CSP text file that tofu reads with `file()` (do not reimplement hashing in HCL; reuse `buildCsp` / `inlineScriptHashes` from `check-demo-build.mjs`, which is a third copy today); or a viewer-response function for HTML only. Sending CSP on all S3 responses is a behaviour change to record. One source of truth, pinned by `infraGuards` text tests. Mismatch window during deploy is harmless in Report-Only.
8. **Upload and cache metadata.** S3 has no per-path headers. Use `scripts/deploy-site.mjs` (tested, like `checkPlan.test.ts`), run after `tofu apply` with bucket/distribution id from `tofu output`: explicit `--cache-control` and `--content-type` (`.webmanifest`, `.js`, `.json`); `assets/` immutable, `icons/`/`about/` 1 day, everything else no-cache. Exclude `index.js` and `csp.json` from the sync. Custom cache policy with MinTTL 0 (CachingOptimized has MinTTL 1s), compression on. Check `vite.config.ts` for other root files (workbox runtime chunk) that must not be long-cached.
9. **Order and retention.** Hashed assets first; `index.html`, `sw.js`, manifest, `config.json` last; then invalidate (`/index.html` is the rewritten key; `/*` counts as one path of the 1,000/month free). No `sync --delete`: open tabs and installed service workers still ask for old hashes; use a lifecycle expiry (30+ days) or versioning.
10. **Deploy-role IAM (initialSetup, applied by hand first).** CloudFront ARNs are generated IDs: scope by `aws:RequestTag`/`aws:ResourceTag` (Application), untested until an apply (same caveat as DECISIONS.md:59; record it). `CreateInvalidation` on the distribution ARN needs a follow-up narrowing or tag scoping. S3 on the one bucket (global name: `hearthwise-` prefix plus suffix). `s3:PutBucketPolicy` is an escalation risk; mitigate with public access block. No `cloudfront:*`/`s3:*`. Bucket and distribution live in the root stack (`infraGuards` forbids `aws_s3_bucket` in initialSetup). Add guard tests; the `hearthwise`-naming and no `budget|hoardwise` test covers new `.tf` files.
11. **Rollback and phasing.** Once Lambda and `$default` are gone, repointing the CNAME at API Gateway serves nothing. Phase: (1) add bucket/distribution/cert, keep Lambda, `$default`, API domain; verify on `*.cloudfront.net`; (2) lower TTL, manual CNAME flip (rollback is flipping back); (3) later PR removes Lambda, `$default`, API domain and mapping with the override. Keep the ACM validation CNAME permanently (renewal).
12. **/api still shares concurrency limit 10.** This fixes assets only; keep the quota request open. Stage throttle (100/50) is shared across all users.
13. **Execute-api URL stays public.** CloudFront needs it as the origin, so it cannot be disabled. Accept (JWT checked in the Lambda), or add a secret origin header checked by the API.
14. **Observability gap (codebase-details).** Static Lambda logs disappear; nothing records CloudFront errors. Add CloudFront 5xxErrorRate and API 5xx/throttle alarms to `alerts.tf` (CloudFront metrics are in us-east-1, needs the alias), put `x-amz-cf-id` in the API access log, and have the deploy wait for `aws cloudfront wait invalidation-completed` and run a post-deploy `curl -I` smoke.

### Minor

- `APP_DOMAIN` empty today means no custom domain: decide whether `*.cloudfront.net`-only is still supported.
- S3 keys are literal, so `//config.json` and `/%63onfig.json` behave differently from the handler; `container-smoke.mjs` only covers the container. Add a post-deploy smoke (headers, CSP on HTML only, deep link 200, `/api/nope` JSON 404, config no-cache, no private key) plus a manual iOS Safari pass.
- Cost: always-free tier ample (1 TB, 10M requests, 2M function invocations, 1,000 invalidation paths); PriceClass_100, no WAF, no logging bucket; confirm the pricing plan keeps the free tier; consider a billing alarm on the existing SNS topic.
- Guard tests that break and need updating: `infraGuards.test.ts:140-145` (hardcoded `lambda_role`, `api_role`, `push_role`), `:165-169` (slices `lambda.tf` between marker comments), `:147` PATCH test, `:278-308` workflow checks (add: sync/invalidate after apply). Remove static Lambda resources: `aws_lambda_function.app`, `archive_file.lambda_zip`, integration, `$default` route, permission, `logs.tf` log group. Stale comments: `lambda.tf` CORS, `api-lambda.tf:139`, README PATCH line.
- Auth0 callback/logout unchanged (hostname unchanged): state as an assumption. Container, demo build (Cloudflare Pages) and API/push Lambdas are unaffected as long as the build script keeps writing `csp.json` and `config.json`.

## 4. Structure suggestion

New `infra/cdn.tf` (bucket, OAC, distribution, policies) and `infra/domain.tf` (us-east-1 cert); trim `lambda.tf` to the API (optionally rename `api.tf`); rename `build-static-handler.cjs`. Design doc `docs/designs/cloudfront-frontdoor.md` following `browser-demo.md` header and section order, with letter-labelled Alternatives (Cloudflare, Lambda@Edge, S3 website hosting, CloudFront over API Gateway only, quota only). Phases, each ending in verification: (1) initialSetup IAM by hand, (2) tf split and cert, (3) headers policy, function and guards, (4) deploy script and workflow, (5) cutover with override, (6) removal then docs.

Docs to update: `CLAUDE.md` (build line, Static Lambda bullet, plan-guard list), `docs/DECISIONS.md` (dated entry; amend ACM, accepted-risk and protected-resource bullets; hosting rows), `DEPLOYMENT.md` and `infra/README.md` (runbook, `APP_DOMAIN`), `docs/MANUAL-CHECKS.md` (iOS, `curl -I`, cutover), `.github/workflows/yarnBuild.yml`, `scripts/check-plan.mjs`.

## 5. Questions for the author

1. Full S3 move now, or CloudFront over API Gateway first (staged)?
2. One apply or two for the cert; how long may CI wait; is a brief outage at the CNAME flip acceptable?
3. CSP stays Report-Only? Computed at build time into tofu, or a CloudFront Function?
4. How long are old hashed assets retained?
5. Real client IP source; does anything rely on `sourceIp`?
6. Accept the public execute-api URL, or add a secret origin header?
7. Remove the Lambda and `$default` in the same change or a later PR?
8. Is `*.cloudfront.net`-only (no `APP_DOMAIN`) still supported?
