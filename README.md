# lidl-mcp

Model Context Protocol (MCP) server for **Lidl (Lidl Plus)** with built-in multi-country support (`nl`, `de` & `hu` in a single server). Connects AI assistants (like Claude Desktop, Cursor, and Continue) directly to Lidl’s supermarket services.

Features include **store search & opening hours**, **weekly digital leaflets & PDF brochures**, **Lidl Plus coupons & Coupon Plus**, **digital receipts (kassabonnen / Kassenbons / blokkok)**, **loyalty summary & stampcards**, and **online shop product lookup**.

---

## ⚡ Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Log In (Optional for Public Offers & Stores)
Public endpoints (stores, weekly leaflets, brochures, anonymous promotions) work without logging in. To access your personal coupons, receipts, loyalty card, and favorite store:
```bash
npm run login
```
* Launches Chrome via Playwright stealth to `accounts.lidl.com` (PKCE OAuth2) and captures the `com.lidlplus.app://callback` redirect automatically.
* Headless/manual fallback: `npm run login -- --manual` (or `--country=de`).

### 3. Check Status
```bash
npm run status
```

### 4. Build & Test
```bash
npm run build
npm test
```

### 5. Run as Persistent Streamable HTTP Server (Optional)
For shared cross-session response caching and zero per-call startup overhead:
```bash
npm run start:http -- --host 127.0.0.1 --port 3000
# or:
MCP_TRANSPORT=http MCP_HTTP_HOST=0.0.0.0 MCP_HTTP_PORT=8090 node dist/index.js
```
Endpoints:
- `POST/GET/DELETE /mcp` (configurable via `--path` / `MCP_HTTP_PATH`, optional bearer auth via `MCP_HTTP_AUTH_TOKEN`)
- `GET /healthz` (process health, active session count, and shared cache stats)

---

## 🌍 Multi-Country Support (`nl`, `de` & `hu`)

A single `lidl-mcp` server supports **Netherlands (`nl`)**, **Germany (`de`)** and **Hungary (`hu`)** simultaneously:
- Default country comes from `LIDL_COUNTRY` (defaults to `nl`).
- Pass `country: "nl"`, `country: "de"` or `country: "hu"` on any country-aware tool to query across borders in the same session (e.g. comparing NL vs. DE weekly offers or checking receipts in both countries).
- Response cache keys are scoped by host, country, language, and auth principal so responses from different countries never collide.
- Hungary (`hu`) uses the `Europe/Budapest` timezone and `hu_HU` locale; it has not yet been verified against every live Lidl Plus HU endpoint.

---

## 🛠️ MCP Tools (26 Tools)

### 1. Authentication, Profile & Loyalty
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_login` | Auth / Session | Check authentication status, refresh expired access token if available, and fetch member identity. |
| `lidl_get_profile` | Read | Get Lidl Accounts OIDC profile & loyalty card details (`nl` / `de` / `hu`). |
| `lidl_get_loyalty_program` | Read | Get loyalty program status, active stampcards, and bottle deposits. |
| `lidl_cache_stats` | Read | Report process-scoped in-memory cache statistics (`hits`, `misses`, `entries`, `hitRate`). |

### 2. Stores & Opening Hours
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_search_stores` | Read | Search NL, DE or HU stores by city, postal code, address, `storeId`, or coordinates. |
| `lidl_get_store_details` | Read | Get store zone, offer region, amenities, and opening hours for a date. |
| `lidl_get_favorite_store` | Read | Get the user's favorite Lidl store (`nl` / `de` / `hu`). |
| `lidl_set_favorite_store` | Write | Set the user's favorite Lidl store (`storeId`, `nl` / `de`). |

### 3. Offers, Digital Leaflets, Brochures & Shop Products
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_get_brochures` | Read | List active flyers/brochures with web view URLs and PDF downloads. |
| `lidl_get_campaign_groups` | Read | List active weekly digital leaflet campaign groups and campaigns. |
| `lidl_get_campaign_offers` | Read | Fetch all products and prices inside a digital leaflet campaign. |
| `lidl_search_offers` | Read | Search across active weekly digital leaflet campaigns by keyword. |
| `lidl_get_leaflet_product` | Read | Get full details, pricing, and disclaimers for a leaflet product ID. |
| `lidl_search_shop_products` | Read | Search `lidl.nl` / `lidl.de` online shop assortment by keyword (returns ERP numbers). |
| `lidl_get_shop_product` | Read | Fetch online shop product details by ERP number (`lidl.nl` / `lidl.de`). |

### 4. Coupons & Promotions
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_get_coupons` | Read | List Lidl Plus coupons (falls back to anonymous promotions when logged out). |
| `lidl_get_coupon_details` | Read | Get detailed terms and validity for a coupon/promotion UUID. |
| `lidl_activate_coupon` | Write | Activate a Lidl Plus coupon for checkout. |
| `lidl_deactivate_coupon` | Write | Deactivate an activated Lidl Plus coupon. |
| `lidl_get_coupon_plus` | Read | Get Coupon Plus spend goals and progress. |

### 5. Digital Receipts (Kassabonnen / Kassenbons / Blokkok)
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_list_receipts` | Read | List digital receipts (`nl` / `de`, optional `yearOffset`). |
| `lidl_get_receipt_details` | Read | Get itemized receipt lines, prices, discounts, and store info (cached 30d). |
| `lidl_get_receipt_summary` | Read | Get receipt summary breakdown (cached 30d). |
| `lidl_set_receipt_favorite` | Write | Favorite or unfavorite a digital receipt. |

### 6. Grocery Trip Planning & Purchase History (Per Country)
| Tool | Type | Description |
| :--- | :---: | :--- |
| `lidl_get_regular_products` | Read | Analyze past receipts for one country (`nl`, `de` or `hu`) to find regular purchases, cadence, and restock candidates. |
| `lidl_plan_grocery_trip` | Read | Match regular purchases and optional extra items in one country against weekly leaflet offers and coupons. |

---

## ⚙️ Environment Variables

| Variable | Description |
| :--- | :--- |
| `LIDL_COUNTRY` | Default 2-letter country code (`nl`, `de` or `hu`, default: `nl`). |
| `LIDL_LANGUAGE` | Optional language override (`nl`, `de`, etc.). |
| `LIDL_TOKENS_FILE` | Override path to `tokens.json` (defaults to `~/.config/lidl-mcp/tokens.json` or `/data/tokens.json`). |
| `LIDL_REFRESH_TOKEN` | Bootstrap refresh token when no token file exists yet. |
| `LIDL_TOKEN_STORE_URL` | Optional HTTP endpoint for external token persistence. |
| `LIDL_TOKEN_STORE_AUTH` | Optional `Authorization` header for `LIDL_TOKEN_STORE_URL`. |
| `LIDL_MCP_CACHE` | Set to `off` to disable the in-process TTL response cache. |
| `LIDL_MCP_CACHE_MAX_ENTRIES` | Maximum cached entries (default: `2000`). |
| `LIDL_HEADLESS` | Set to `true` to run Playwright login browser headless. |
| `MCP_TRANSPORT` | Set to `http` to run the Streamable HTTP server instead of stdio. |
| `MCP_HTTP_HOST` | Bind address in HTTP mode (default: `127.0.0.1`). |
| `MCP_HTTP_PORT` | Listen port in HTTP mode (falls back to `PORT`, default: `3000`). |
| `MCP_HTTP_PATH` | MCP HTTP endpoint path (default: `/mcp`). |
| `MCP_HTTP_AUTH_TOKEN` | Optional Bearer token required on the MCP HTTP endpoint. |
| `MCP_HTTP_SESSION_IDLE_MS` | Idle session expiry in ms (default: `1800000` / 30 min). |

---

## 🗄️ Export Receipts to PostgreSQL

`scripts/export-receipts-pg.ts` copies one calendar year of Lidl Plus receipts, with their line items, into PostgreSQL (`receipts` and `receipt_lines` tables, created if missing). It needs a saved Lidl session (`npm run login`). Receipts are keyed by ticket id, so a rerun only fetches new ones; `--refresh` re-fetches everything.

```bash
PGHOST=db.example.lan npx tsx scripts/export-receipts-pg.ts --year=2026 --country=hu
```

The connection uses the standard `PGHOST`, `PGPORT`, `PGDATABASE` and `PGUSER` variables (defaults: `localhost`, `5432`, `lidl`, `lidl`). The password is read from `PGPASSWORD` or `~/.pgpass`, as with `psql`.

---

## 📄 License

MIT — see [LICENSE](LICENSE).
