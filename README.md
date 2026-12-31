# pima-cli

A command-line bridge to **PIMA** — for humans and AI agents (Codex, Claude
Code). OAuth device-flow auth, GitHub-style scopes, and built-in **skills** that
teach agents how the domain works.

It is a thin client over PIMA's existing JSON API. It implements **no** business
logic — it calls the same endpoints the PIMA web app uses, sending
`X-Pima-View: lean` so responses are domain-shaped, not UI-shaped.

## Connect Claude or Codex with hosted MCP

Hosted Pima MCP is the recommended setup for Claude and Codex. It uses browser
OAuth and requires no Node, npm, Pima CLI installation, or shell profile edits.

1. Open **Connect Claude or Codex** in your Pima account menu for setup
   instructions and the **Copy prompt** button.
2. Add `https://pima.io/mcp` in your client. In **Claude / Cowork**, add a
   custom connector and choose OAuth with automatic registration. Your
   workspace owner may need to add the connector first. In **Codex**, add
   an HTTP MCP server named **Pima** in MCP settings.
3. Complete Pima sign-in in your browser and approve the company and access
   you want to share. Start with read-only access.
4. Paste the prompt from Pima into your conversation. It asks the agent to
   verify your account and granted access with `pima_connection`, then read
   the getting-started skill and discover available tools.

The hosted connection uses its own OAuth sign-in. Existing CLI device-flow
tokens continue to work with the CLI. For terminal commands and scripts, use
the CLI setup below.

## Install the CLI

```
npm i -g @pima-io/cli      # or: npx @pima-io/cli
```

Update an existing global install:

```
pima update
```

## Quick start

```
pima auth login
pima questions
pima resources
pima skill getting-started
```

`pima auth login` uses the **OAuth 2.0 device flow** (like `gh auth login`): it
shows a one-time code, opens your browser to approve it, and polls the server
until you finish. No callback server. The token lives in your OS keychain.

### Headless CLI and scripts

```
PIMA_TOKEN=… pima orders list --json | jq
```

## Retail lingo vs PIMA models

PIMA's model names don't match the labels the business uses. Get this wrong
and you pull the wrong data (full detail: `pima skill data-model`):

| Retail / UI term | PIMA model | Example | CLI usage |
|---|---|---|---|
| **Class** | `Style` | "Knit Tops" | not a metrics grain; nearest rollups: `--group-by category` / `product_type` |
| **Style** | `ProductLine` | "California T-Shirt" | `--group-by style`, `--style` / `--exclude-style` |
| **Product** (colorway) | `Product` | "California T-Shirt – Black" | `--group-by product` |
| **SKU** (size variant) | `Sku` | "BMTSW001-BLK-M" | `--group-by sku`, `pima sku show` |

When someone says "Style" they almost always mean a `ProductLine`.

## Skills vs. help

- `pima help` / `--help` → **syntax** (flags, args).
- `pima questions` → **business Q&A mappings** (what to ask and which command to run).
- `pima skill` → **understanding** (how a domain works, gotchas, recipes).

```
pima skill                 # list
pima skill data-model      # full text of one skill
pima skill metabase        # ad-hoc data aggregation with authorized mb CLI
pima skill --all           # everything, for an agent to slurp once
pima skill order-routing --json
pima calendar resolve --fy 2025 --nrf-week 48
pima questions --match "who sold tshirts"
pima questions --category product --json
```

v1 skills: `getting-started`, `data-model`, `calendar`, `order-routing`, `scopes`
(backfill: `inventory`, `fulfillment`, `purchasing`, `recipes`,
`question-catalog`, `metabase`, `versions`, `comments`, `feedback`).

## Customer privacy removal

Export the spreadsheet as UTF-8 CSV, then preview the exact customer scope:

```sh
pima customer erasure preview requests.csv --out preview.json
pima customer erasure submit preview.json --yes
pima customer erasure status preview.json --out results.csv
pima customer erasure resume preview.json --yes
```

Preview resolves each email and saves customer IDs in a local plan. Review
missing, ambiguous, invalid, and duplicate rows before submission. The CLI calls
one customer at a time; add `--concurrency 3` for limited parallelism. Progress
is saved locally so resume keeps successful requests. Shopify acceptance does
not confirm erasure completion. The plan contains sensitive source emails.
Read `pima skill customer-erasure` (MCP: `skill://customer-erasure`) for the
full workflow: resolve identifiers before removal, use PIMA for its direct
Shopify/Stripe integrations, and let the agent install/authenticate applicable
external CLI/MCP tools using the company runbook. Other providers remain outside
the CLI runtime. Track their outcomes in a separate agent-owned checkpoint.
The current CSV results cover PIMA/Shopify; inspect the raw removal-status
endpoint separately for Stripe, and verify downstream completion before closing
the whole request.

When offered by PIMA, `delete_stripe_customer` explicitly deletes
one captured Stripe customer with separate consequence approval. It removes
saved cards and immediately cancels active subscriptions; it is irreversible.
Use the `customer-erasure` skill for the confirmation parameters and read
`stripe_redactions[].customer_deletion` for its result. **Customer deleted**
does not mean transaction redaction or the whole privacy request is complete.
PIMA owns the Stripe API choice and reconciliation. The CLI invokes PIMA
actions and reports their outcomes; a failed check never approves deletion.

## Order contact exports

In Orders, select products, size SKUs, or SKU prefixes and choose **Awaiting
fulfillment**. Preview the affected orders, units, and unique emails, then export
one row per order or one row per email. Partial orders are included only when a
selected item is still outstanding. The same filters and rules are available in
the CLI (requires `orders:read` and `customers:read`):

```sh
pima resource export orders --filter sku_prefixes=BM17305.1609RIN,BM12160.1609RIN --filter fulfillment=awaiting --preset order_contacts --preview
pima resource export orders --filter sku_prefixes=BM17305.1609RIN,BM12160.1609RIN --filter fulfillment=awaiting --preset unique_emails --output emails.csv
```

Downloads use new local files without overwriting. Contact CSVs use private,
expiring links. See `pima skill recipes` for missing-email handling, exact size
selection, snapshot timestamps, and the MCP export tools.

## Distribution center alteration eligibility

Configure a company's **Default Distribution Center** and a style's
**Eligible for distribution center alterations** setting through generic resource
updates. The fields are `companies.default_distribution_center_id` and
`product_lines.dc_alterations_allowed`; business Style means ProductLine and covers
all its colorways and sizes. Run `pima skill recipes` for the complete workflow,
including manifest refresh, permissions, exact ID mapping, and bulk verification.
The flag permits alteration work at the configured DC; it does not assign work
there. Stores can alter any style. Unapproved DC requests are rejected, while
normal inventory allocation (including DC-to-store OOS rerouting) remains
available. Existing work and garment transport use the normal workflow.

## Discoverability

The server self-describes its full resource surface at
`GET /api_manifest.json`. The CLI fetches and caches it (24h) so you—or an
agent—can introspect before acting:

```
pima resources                  # every resource: id, domain, scopes, access (r/c/u/d), #fields/#filters/#actions
pima resources --domain orders  # filter to one domain
pima resource describe orders   # full contract: access, search/filters, create/update fields, actions, paths
pima resource link orders --filter status=shippable  # browser URL for a resource/filter context
pima resource export customers --q Dolph  # server-side CSV export, with filters/sort/view preserved
pima resource history order_items 12345   # PaperTrail history for a resource record
pima resource comments products 42        # comments + @-mention metadata
pima questions                            # example business questions + preferred commands
pima calendar resolve --fy 2025 --nrf-week 48
pima metrics sales --fy 2025 --nrf-week 48
pima metrics sales --period "nrf week 48 in FY2025" --json
pima metrics sales --today --channel pos --city "Los Angeles"
pima metrics sales --today --channel pos --group-by location_group
pima metrics sales --today --location-group-id 12 --group-by location_group
pima metrics products --date 2026-06-06 --location-ids 12,34 --group-by style
pima metrics products --today --group-by product_type --location-group-by city
pima metrics team --today --group-by location_group --limit 3
pima metrics team --today --q tshirts --sort units --group-by all
pima inventory availability --sku BMSKUJY3 --short-name POS
pima inventory availability --live --all-pos --include-zero --limit 250 --page 1 --json
pima inventory risk --live --q tshirts --city "Los Angeles" --channel pos --low-stock 5 --at-risk
pima inventory fulfillment --sku BMSKUJY3 --city "Los Angeles" --channel pos
pima inventory transfers --sku BMSKUJY3 --short-name POS --direction inbound
pima alteration cancel 74902 --dry-run
pima alteration cancel 74902 --yes
pima templates send-test receipt --email preview@example.com --product 101 --yes
pima metabase login                  # provision Metabase access and enroll mb
pima skill resources            # live agent briefing rendered from the manifest, grouped by domain
```

The manifest is **gated**: the server only serves it to an active,
authenticated PIMA user and filters it to the caller's ability ∩ token scopes,
so inaccessible resources are simply absent and each resource carries an
`access` block (read/create/update/destroy) reflecting what your token can
actually do. The cache is keyed per token, so a re-login with different scopes
gets a fresh manifest automatically.

`resource describe` is the static manifest contract; `resource fields` is the
live create form. MCP clients can discover resources with `pima_resources`,
`pima_describe`, and `manifest://resources`. Add `--refresh` to the CLI commands
to bypass the CLI's manifest cache.

Newer manifest versions include agent-facing docs for each resource/model/action:
business terms, when to use the resource, capabilities such as history/comments
and export, exact query parameter choices/examples, owner path params, and
action preconditions/side effects/dry-run guidance.

## Metabase CLI enrollment

Users can act through the official Metabase `mb` CLI without manually copying
API keys. Enrollment creates a key, so PIMA requires `reports:write` and the
reports permission. Existing profiles need no new key when Access expires.
With Cloudflare Access enabled, install Cloudflare’s `cloudflared` and use your
organization's Google sign-in. Run the Access login in a terminal and keep
its output private. For initial enrollment run

```
cloudflared access login https://metabase.pima.io >/dev/null
pima metabase login
```

For the production PIMA host, this enrolls `mb` against
`https://metabase.pima.io` and normally prints the `pima-production` profile.
PIMA invites/provisions your current membership in Metabase, creates a personal
Metabase API key server-side, pipes it into
`mb auth login`, and never prints the key. If `mb` is not installed, PIMA CLI
installs `@metabase/cli` globally with npm and retries. After that, agents can
use:

```
pima metabase exec -- card list --profile pima-production
pima metabase exec -- card query <id> --profile pima-production --export-format csv > results.csv
```

`pima metabase exec --` forwards arguments and stdin to the official Node
`mb` CLI. It checks Access and injects the user's short-lived token only for
the production Metabase HTTPS origin. Keep other hosts on their own profiles
with plain `mb`. Never paste a token into a prompt or MCP config.

`pima_metabase_connection` checks enrollment for the current membership
with `reports:read`. To opt into saved-question reads with your own local
profile, start `pima mcp --metabase-profile pima-production`. This adds
`pima_metabase_question` (question ID and optional row limit, maximum 100).
Use only a profile belonging to the same person and organization. The local
profile controls Metabase permissions. Hosted PIMA MCP cannot read local
profiles. Both tools require the corresponding PIMA server update.

For ad-hoc aggregation questions that do not have a first-class PIMA command,
agents should inspect `pima questions` and the live API manifest first, resolve
entity ids through PIMA resources, then use `pima metabase exec -- query` when Metabase is already
authorized. Example: for "Find our average parcel weight from DW over the last
few months", inspect `shipments` with `pima resource describe shipments
--refresh`, resolve DW with `pima resource list locations --q DW --json`, then
run an aggregate `pima metabase exec -- query` over the shipment location/date/weight fields. Save
or create a Metabase card only when the answer needs to be shareable with the
team. Full workflow: `pima skill metabase`.

## Example questions

Run `pima questions` for command mappings, or `pima skill question-catalog` for
the full markdown skill. Useful prompts include:

Saved location groups use Pima's actual `LocationGroup` model. Use
`--location-group`, `--location-group-id`, or `--location-group-ids` to select
those records, and `--group-by location_group` / `--location-group-by
location_group` to group by them. Use `--city`, `--state`, or `--group-by
city|state|location` for ad-hoc geographic rollups. `region` remains a legacy
alias for `location_group`.

NRF / retail calendar questions should use PIMA's server-side merch calendar,
not hand-rolled date math. Use `pima calendar resolve --fy 2025 --nrf-week 48`
to inspect dates, or pass `--fy` plus `--nrf-week`, `--nrf-month`, or
`--nrf-quarter` directly to `metrics` commands. `--period "nrf week 48 in
FY2025"` is supported for agent-friendly phrasing.

**Sales / Store Health**

- "How are POS sales today by saved LocationGroup?"
- "Which California stores are underperforming today?"
- "Compare Los Angeles POS sales this week vs last week."
- "Which stores have the highest AOV today?"
- "Which store has the best sales per labor hour this week?"
- "Show me POS sales for SoHo and Nashville last Saturday."
- "Pull net rev in NRF week 48 in FY2025."
- "Compare POS net revenue in NRF week 48 FY2025 to last year."

**Product Performance**

- "What were the top selling styles in LA last Saturday?"
- "What SKUs drove the most revenue today?"
- "Which categories are returning the most this month?"
- "What are the top women's styles in California this week?"
- "What product types are selling best by city?"
- "Which SKU has the highest return rate in the last 30 days?"
- "What were the top styles in NRF week 48 FY2025?"

**Team Performance**

- "Who were the top performing team members in each LocationGroup today?"
- "Who sold the most tshirts today?"
- "Who had the highest sales per hour this week?"
- "Who sold the most women's products in LA?"
- "Rank team members by units sold in Nashville last Saturday."
- "Which team members have high sales but low UPT?"
- "Who sold the most in NRF week 48 FY2025?"

**Ad-hoc Data Aggregation**

- "Find our average parcel weight from DW over the last few months."
- "Build a shareable report for average shipment weight by warehouse."

**Inventory**

- "How many white pima tees are on hand in SoHo?"
- "What tshirts are available in Los Angeles stores?"
- "Which stores are low on best-selling SKUs?"
- "What inventory is transferring into Nashville?"
- "Which SKUs are oversold or have negative sellable counts?"
- "Where can we fulfill this SKU from nearby?"

**Ops / Order Routing**

- "What shippable orders are blocked right now?"
- "Which unshippable items can be rerouted to another store?"
- "Show me the routing issues for SoHo."
- "Find orders stuck because inventory is pending transfer."

**Audit / Collaboration**

- "What changed on order item 12345?"
- "Show comments and @mentions on product 42."
- "Create a direct Pima link for the POS orders view filtered to today."
- "Export customers matching Dolph."
- "File feedback that the metrics endpoint should support sell-through by SKU."

**Compound**

- "Who sold the most tshirts today, broken down by LocationGroup, and are those stores low on those tshirts?"

## Advanced: local MCP server over stdio

Use the [hosted MCP setup](#connect-claude-or-codex-with-hosted-mcp) for new
Claude and Codex connections. Existing local integrations can continue to use
`pima mcp` over stdio with a CLI token. The local server starts in read-only
mode. Adding `--write` exposes write tools within the token's scopes.

The tools and client configuration below describe the local server. Use tool
discovery in your hosted connection to see what it supports.

Tools: `pima_question_catalog`, `pima_calendar_resolve`, `pima_resources`, `pima_describe`, `pima_list`,
`pima_show`, `pima_fields`, `pima_search`, `pima_routing`, `pima_sales_summary`,
`pima_product_performance`, `pima_team_performance`, `pima_inventory_availability`,
`pima_inventory_risk`, `pima_inventory_fulfillment_recommendations`,
`pima_inventory_transfers`, `pima_report` for legacy report payloads — plus
`pima_reroute`, `pima_create`, `pima_update`, `pima_action`,
`pima_template_test_send`, and feedback tools with `--write`.
Skills are exposed as MCP resources (`skill://data-model`, …) and the full
surface as `manifest://resources`, so the agent introspects and reads the domain
model before acting.

Agents should call `pima_question_catalog` before business-metric questions. It
returns the same mappings as `pima questions --json`, including prompts like
"who sold the most tshirts today?" and the optimized `metrics`/`inventory`
commands to use before raw resource paging.

Example client config (read-only):

```json
{
  "mcpServers": {
    "pima": {
      "command": "npx",
      "args": ["-y", "@pima-io/cli", "mcp"],
      "env": { "PIMA_TOKEN": "<token>" }
    }
  }
}
```

For write access add `"--write"` to `args` and use a token holding the needed
`:write` scopes.

## Scopes

GitHub-style `<domain>:<read|write>`. `write` includes `read`. Effective access
= granted scopes ∩ your PIMA ability ∩ membership. `read_only` preset =
every `<domain>:read`. Live source of truth: `GET /oauth/scopes`.

| Domain | write enables (examples) |
|---|---|
| `orders` | reroute items, bulk-edit, approve/cancel, returns |
| `inventory` | adjust, stow, cycle counts, replenish |
| `transfers` | create/accept/cancel, box missing/found |
| `fulfillment` | pick/pack/weigh, ship accept/cancel |
| `products` | edit catalog, bulk edits, imports |
| `pricing` | coupons, price changes, sales plans |
| `purchasing` | create/accept/undo POs, costs |
| `customers` | edit customers, credits |
| `reports` | generate reports, save layouts |
| `feedback` | file bugs, questions, feature requests |
| `admin` | company/location/user/role/integrations |

Full taxonomy: `pima skill scopes`.

## Output & exit codes

`--json` (lean JSON), `--csv` (exports), default human table. Exit codes:
`0` ok · `1` error · `3` auth/scope denied · `4` not found · `5` validation.
Write commands support `--dry-run` and require `--yes`. Dry-runs authenticate
and check the live manifest access/action before printing the request, but they
do not send the mutation.

## Develop

```
npm install
npm run build
./bin/dev.js auth status        # run without building
npm test
```

Commands live in `src/commands/<topic>/<cmd>.ts` (oclif). Shared transport,
auth, output, and skills loaders are in `src/lib/`. Skills are markdown in
`skills/`.

## License

MIT.

Development note: `--host` and `PIMA_HOST` are only needed for local or
development PIMA instances. The production host is `https://pima.io`.
