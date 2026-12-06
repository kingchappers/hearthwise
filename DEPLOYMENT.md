# Deploying Hearthwise

Two ways to run it. Self-hosting (a container on your own machine) is in [`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md). This page is the AWS route: Lambda, DynamoDB and Auth0, deployed by GitHub Actions from `main`.

Hearthwise shares an AWS account, a state bucket and a GitHub OIDC provider with another app. Every Hearthwise resource name starts with `hearthwise`, and nothing here may touch the other app's resources. Read [`SECURITY.md`](SECURITY.md) before you start.

## 1. Once, by hand: the deploy role

Needs administrative AWS credentials. It reads the shared state bucket and OIDC provider as data sources and manages neither.

```bash
cd infra/initialSetup
cp terraform.tfvars.example terraform.tfvars   # edit: bucket, region, repository IDs. Git-ignored.
tofu init -backend-config=backend.hcl
tofu plan      # only the role, its policy and the attachment. Anything else: stop.
tofu apply
```

Details and the limits of that role: [`infra/initialSetup/README.md`](infra/initialSetup/README.md). Only a workflow on `main` can assume it; a pull request never gets AWS access.

## 2. Once, by hand: Auth0

Follow [`docs/AUTH0.md`](docs/AUTH0.md) (the API, the single-page application, access between them).

Optional first-login alert: install `infra/auth0/first-login.js` as its top comment says. Create the access key for the `hearthwise-auth0-alerts` IAM user **by hand in the AWS console** and paste it straight into the Action's secrets. OpenTofu never creates it, and it must not be stored anywhere else. AWS emails a confirmation link to the alert address; no alert arrives until it is clicked.

## 3. Once, by hand: push keys

```bash
yarn install
scripts/setup-vapid-keys.sh
```

It creates a key pair, puts the private half in SSM (`/hearthwise/vapid-private-key`) and the public half in the repository secret `VAPID_PUBLIC_KEY`. Neither is printed or written to disk. Re-running with `--force` replaces the keys and silently ends reminders on every installed phone, so don't.

### Calendar key

Calendar links are encrypted before they are stored. The key is 32 random bytes in SSM, made once by hand, **before** the deploy that adds this step (until it exists, adding a calendar answers "Calendars are not set up on this server" and nothing else changes):

```bash
aws ssm put-parameter --name /hearthwise/calendar-key --type SecureString --value "$(openssl rand -base64 32)"
```

The value is not printed. Both Lambdas read only this parameter and the push key. Do not run it again with `--overwrite`: a new key makes every stored link unreadable, and each person has to paste their links again. There is no rotation in this phase. In the container the key is `CALENDAR_KEY`, or the file `calendar.key` in the data directory (made on first start, mode 0600); keep it apart from backups, which hold only the encrypted links.

## 4. Repository settings

In GitHub, Settings, Secrets and variables, Actions:

| Name | Kind | Value |
|---|---|---|
| `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_AUDIENCE` | secret | from Auth0 |
| `VAPID_PUBLIC_KEY` | secret | set by the script above |
| `ALERT_EMAIL` | variable | where sign-up alerts go (optional) |
| `APP_DOMAIN` | variable | custom domain (optional). A variable, not a secret: the plan check protects it |
| `CDN_DOMAIN_READY` | variable | leave unset until the front door's certificate is issued (see "The front door" below), then `true` |
| `ALLOW_DESTRUCTIVE_DEPLOY` | variable | leave unset. `true` lets one deploy delete the data table, domain, certificate, distribution or bucket |

The deploy role's ARN (the `github_actions_role_arn` output of step 1) is written in `.github/workflows/yarnBuild.yml` (`role-to-assume`); check it matches your account.

## 5. Deploy

Merging to `main` builds, tests and deploys (`tofu apply`). The deploy fails, by design, if the plan would delete the table or the domain. To run it by hand instead:

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # git-ignored
tofu init -backend-config=backend.hcl
tofu plan -out=tfplan
tofu show -json tfplan > plan.json
node ../scripts/check-plan.mjs plan.json
tofu apply tfplan
```

Never commit or upload `tfplan` or `plan.json`: they can hold secrets.

After the first apply, check a PATCH reaches the API and not the site:

```bash
curl -si -X PATCH "$(tofu output -raw api_endpoint)api/health" | head -5
```

Expected: `401` or `404` with `content-type: application/json`.

## The front door (CloudFront and S3)

The app's files are served from a private S3 bucket through CloudFront, and `/api/*` goes on to API Gateway from the same hostname. Until the files are on it, a page load makes about 100 Lambda invocations and can be throttled (a `Service Unavailable` page). Design: [`docs/designs/cloudfront-frontdoor.md`](docs/designs/cloudfront-frontdoor.md).

Before the first deploy, apply the deploy role's second policy by hand (`infra/initialSetup`, `tofu apply`). Then, in order:

1. **Phase 1, add it.** Merge to `main`. The deploy creates the bucket, the distribution, the certificate and the alarms, uploads the site, and runs the live checks. The existing Lambda and API Gateway domain are untouched, and the site's address does not change. The apply waits for the distribution (5 to 15 minutes).
2. **Look at it.** `tofu output distribution_domain` is its address (for example `https://dxxxx.cloudfront.net`). To sign in there, first add that address, with no path and no trailing slash, to the Auth0 application's **Allowed Callback URLs**, **Allowed Logout URLs** and **Allowed Web Origins** ([`docs/AUTH0.md`](docs/AUTH0.md), section 2), and remove it again after step 5. Then open it on a computer and a phone: sign in, install and reload offline. An invite link made there names `APP_DOMAIN`, not this address, so check invite links after step 5. The checks in [`docs/MANUAL-CHECKS.md`](docs/MANUAL-CHECKS.md) under "Front door" say which apply where.
3. **Validate the certificate.** `tofu output cdn_validation_cname` gives a CNAME. Add it at your DNS provider and keep it there for good (renewal uses it). Wait until the certificate shows Issued in ACM in us-east-1 (`aws acm describe-certificate --region us-east-1`).
4. **Put the hostname on it.** Set the repository variable `CDN_DOMAIN_READY` to `true` and deploy again. If the certificate is not issued yet, CloudFront refuses the change and nothing else is touched. Check with `curl --resolve $APP_DOMAIN:443:<an address of distribution_domain> https://$APP_DOMAIN/`.
5. **Phase 2, switch.** A day ahead, lower the TTL of the `APP_DOMAIN` record. Then change that record to a CNAME to `tofu output cdn_cname_target`. Watch the alarms and run the phone checks. **To go back, change the record to its old value** (the API Gateway domain's target); the old setup is still there. Wait at least a week.
6. **Phase 3, remove the old.** A later change deletes the static Lambda, its role and log group, the `$default` route, and the API Gateway custom domain, its mapping and its certificate. The plan check blocks that, so set the repository variable `ALLOW_DESTRUCTIVE_DEPLOY` to `true` for that one deploy and remove it afterwards.

## 6. Check it on real phones

Run [`docs/MANUAL-CHECKS.md`](docs/MANUAL-CHECKS.md). Push on an iPhone only works once the app is on the Home Screen.

## Container

Set it up as in [`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md): first-run setup code, invites, backups. Push keys are made on first start and kept in `vapid.json` in the data directory (mode 0600). Back that file up with the database: a new one ends reminders on every installed phone.
