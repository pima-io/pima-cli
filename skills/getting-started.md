---
name: getting-started
description: Orientation — auth, scopes, output modes, exit codes, and the read→write safety model
when_to_use: First time using the pima CLI, or wiring it into an agent
scopes: []
related: [scopes, data-model, calendar, question-catalog, customer-erasure, metabase, feedback]
---

# Getting started with the PIMA CLI

The `pima` CLI is a thin client over PIMA's existing JSON API. It does not
implement business logic — it calls the same endpoints the PIMA web app uses,
authenticated with OAuth and scoped per domain.

## Authenticate (gh-style device flow)

```
pima auth login --host https://pima.io
```

This prints a one-time code, opens your browser to approve it, and **polls**
the server until you finish — no callback server, no pasting tokens. The token
is stored in your OS keychain, keyed by host.

- By default, login requests the `read_only` preset (every `<domain>:read`)
  plus `feedback:write`, so you can file bugs and ask questions. No other
  write access unless asked for; `--read-only` requests strictly the reads.
- `pima auth login --scopes orders:read,orders:write,inventory:read` requests
  exactly those scopes; you still approve them on the consent screen.
- `pima auth status` shows who you are and what scopes you hold.

## Update the CLI

```
pima update
```

This installs the latest published `@pima-io/cli` from npm using the same global
npm package name as the install command.

## Headless / agent use

Set `PIMA_TOKEN` (a personal access token) and `PIMA_HOST` to skip the browser
flow entirely:

```
PIMA_HOST=https://pima.io PIMA_TOKEN=… pima orders list --json | jq '.[0]'
```

## Common reads

```
pima resources
pima resource describe orders
pima resource list orders --variant pos --filter completed_from=2026-06-08 --json
pima metrics sales --today --channel pos
pima calendar resolve --fy 2025 --nrf-week 48
pima metrics sales --fy 2025 --nrf-week 48 --json
```

## Metabase reports

Use PIMA to broker a personal Metabase API key and log the official Metabase CLI
(`mb`) in without exposing the key:

```
pima metabase login
pima metabase exec -- card query <id> --profile pima-production --export-format csv > results.csv
```

On the production PIMA host, this uses `https://metabase.pima.io` and normally
prints the `pima-production` profile. Enrollment requires `reports:write`. For
Cloudflare Access, first run `cloudflared access login https://metabase.pima.io >/dev/null`
in your own terminal. Repeat just that step to renew an expired session.

If `mb` is missing, `pima metabase login` installs `@metabase/cli` globally with
npm and retries the login. Pass `--skip-install` to fail instead.

For ad-hoc aggregation questions that no optimized PIMA command answers cleanly,
such as average parcel weight by warehouse over a date range, use
`pima skill metabase`. The workflow is: inspect `pima questions` and the live
API manifest first, resolve relevant ids through PIMA resources, then run an
ad-hoc `pima metabase exec -- query`; create a saved Metabase card only when the result needs to be
shareable with the team.

## Output modes

Every read command supports three:

- default → human table
- `--json` → raw lean JSON (agent-native; pipe to `jq`)
- `--csv` → for list/report exports

The JSON is the **lean** payload: PIMA strips UI-only fields and returns
domain-shaped data plus `can_*` permission flags.

## The read→write safety model

- Read commands are always safe.
- Write commands (`reroute`, `adjust`, `accept`, `cancel`, …) require the
  matching `<domain>:write` scope. A read-only token gets a clean **exit code 3**
  (forbidden) instead of mutating anything.
- Write commands support `--dry-run` (print the request without sending) and
  require `--yes` (or an interactive confirm) before they execute.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Command finished. Dry runs and unconfirmed writes can also exit 0. Read back the affected record to verify a write. |
| 1 | generic error |
| 3 | not authenticated / scope denied |
| 4 | not found |
| 5 | validation error |

## Going deeper

Run `pima skill` to list every skill. Start with `pima skill data-model` — it
explains the one naming trap that trips up almost everyone (the model names do
not match the labels you see in the UI).

Use `pima skill question-catalog` for example business questions and the
optimized command path for each one.

Use `pima skill metabase` for ad-hoc data aggregation through the authorized
Metabase CLI when the answer does not have a first-class PIMA command.

Use `pima skill customer-erasure` for approved customer privacy requests: PIMA
CSV removal, direct Shopify/Stripe status, and agent coordination of other
services through their own CLI/MCP tools and a company-specific runbook.

Use `pima skill feedback` to learn when to file bugs, ask questions, or request
features from an agent session.
