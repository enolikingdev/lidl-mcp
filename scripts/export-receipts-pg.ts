/**
 * Export Lidl Plus receipts (with line items) for one calendar year into PostgreSQL.
 *
 * Usage:
 *   PGHOST=<db-host> npx tsx scripts/export-receipts-pg.ts --year=2026 --country=hu
 *   npx tsx scripts/export-receipts-pg.ts --year=2026 --country=hu --refresh   # re-fetch receipts already stored
 *
 * Connection: PGHOST / PGPORT / PGDATABASE / PGUSER (defaults: localhost / 5432 / lidl / lidl); the password comes from
 * PGPASSWORD or ~/.pgpass, as with psql. Requires a saved Lidl session (`npm run login`).
 *
 * Idempotent: tables are created if missing and receipts are keyed by ticket id, so a rerun
 * only fetches receipts that are not stored yet (unless --refresh).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { LidlClient } from "../src/client.js";
import { mapWithConcurrency } from "../src/concurrency.js";
import type { Receipt } from "../src/types.js";

const args = process.argv.slice(2);
const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const year = Number(arg("year") ?? new Date().getFullYear());
const country = (arg("country") ?? process.env.LIDL_COUNTRY ?? "hu").toLowerCase();
const refresh = args.includes("--refresh");

const conn = {
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? "lidl",
  user: process.env.PGUSER ?? "lidl",
};

function pgpassLookup(): string | undefined {
  const file = process.env.PGPASSFILE ?? path.join(os.homedir(), ".pgpass");
  if (!fs.existsSync(file)) return undefined;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [h, p, d, u, ...rest] = line.split(":");
    const ok = (v: string, want: string) => v === "*" || v === want;
    if (ok(h, conn.host) && ok(p, String(conn.port)) && ok(d, conn.database) && ok(u, conn.user)) {
      return rest.join(":");
    }
  }
  return undefined;
}

const SCHEMA = `
create table if not exists receipts (
  id              text primary key,
  country         text not null,
  purchased_at    timestamptz not null,
  local_date      date not null,
  store_id        text,
  store_name      text,
  total           numeric(14,2) not null,
  total_discount  numeric(14,2),
  currency        text,
  line_count      integer not null,
  fetched_at      timestamptz not null default now()
);
create index if not exists receipts_local_date_idx on receipts (local_date);

create table if not exists receipt_lines (
  receipt_id   text not null references receipts(id) on delete cascade,
  line_no      integer not null,
  description  text not null,
  quantity     numeric(12,3) not null,
  unit_price   numeric(14,2),
  price        numeric(14,2) not null,
  discount     numeric(14,2),
  tax_group    text,
  primary key (receipt_id, line_no)
);
create index if not exists receipt_lines_description_idx on receipt_lines (description);
`;

async function saveReceipt(pool: pg.Pool, r: Receipt, fallbackDate: string) {
  const lines = r.lines ?? [];
  // One pooled connection per receipt so concurrent transactions never interleave.
  const db = await pool.connect();
  await db.query("begin");
  try {
    await db.query(
      `insert into receipts (id, country, purchased_at, local_date, store_id, store_name, total,
                             total_discount, currency, line_count, fetched_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
       on conflict (id) do update set
         country = excluded.country, purchased_at = excluded.purchased_at,
         local_date = excluded.local_date, store_id = excluded.store_id,
         store_name = excluded.store_name, total = excluded.total,
         total_discount = excluded.total_discount, currency = excluded.currency,
         line_count = excluded.line_count, fetched_at = now()`,
      [
        r.id,
        country,
        r.date,
        r.localDate ?? fallbackDate,
        r.storeId ?? null,
        r.storeName ?? null,
        r.total,
        r.totalDiscount ?? null,
        r.currency ?? null,
        lines.length,
      ]
    );
    await db.query("delete from receipt_lines where receipt_id = $1", [r.id]);
    for (const [i, l] of lines.entries()) {
      await db.query(
        `insert into receipt_lines (receipt_id, line_no, description, quantity, unit_price, price, discount, tax_group)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [r.id, i + 1, l.description, l.quantity, l.unitPrice ?? null, l.price, l.discount ?? null, l.taxGroup ?? null]
      );
    }
    await db.query("commit");
  } catch (err) {
    await db.query("rollback");
    throw err;
  } finally {
    db.release();
  }
}

async function main() {
  const password = process.env.PGPASSWORD ?? pgpassLookup();
  const db = new pg.Pool({ ...conn, password, max: 4 });
  await db.query(SCHEMA);

  const client = new LidlClient();
  // The ticket list endpoint pages by year relative to now (yearOffset 0 = current year).
  const yearOffset = new Date().getFullYear() - year;
  const list = await client.listReceipts({ country, yearOffset: yearOffset || undefined });
  const inYear = list.filter((r) => (r.localDate ?? r.date).startsWith(String(year)));

  const existing = new Set(
    (await db.query<{ id: string }>("select id from receipts where id = any($1)", [inYear.map((r) => r.id)]))
      .rows.map((row) => row.id)
  );
  const todo = refresh ? inYear : inYear.filter((r) => !existing.has(r.id));
  console.log(
    `${country.toUpperCase()} ${year}: ${list.length} receipts listed, ${inYear.length} in ${year}, ` +
      `${existing.size} already stored, fetching ${todo.length}`
  );

  let saved = 0;
  const failed: string[] = [];
  await mapWithConcurrency(todo, 4, async (summary) => {
    try {
      const detail = await client.getReceiptDetails({ ticketId: summary.id, country });
      // Detail payloads sometimes omit header fields the list has.
      const merged: Receipt = {
        ...detail,
        date: detail.date || summary.date,
        localDate: detail.localDate ?? summary.localDate,
        total: detail.total || summary.total,
        currency: summary.currency ?? detail.currency,
        storeId: detail.storeId ?? summary.storeId,
        storeName: detail.storeName ?? summary.storeName,
      };
      await saveReceipt(db, merged, (summary.localDate ?? summary.date).slice(0, 10));
      saved++;
    } catch (err) {
      failed.push(`${summary.id}: ${(err as Error).message}`);
    }
  });

  const stats = await db.query(
    `select count(*)::int as receipts, min(local_date)::text as first, max(local_date)::text as last,
            sum(total)::text as total, (select count(*)::int from receipt_lines l join receipts r on r.id = l.receipt_id
                                         where extract(year from r.local_date) = $1) as lines
       from receipts where extract(year from local_date) = $1`,
    [year]
  );
  console.log(`saved ${saved}, failed ${failed.length}`);
  for (const f of failed) console.log(`  failed ${f}`);
  console.log("in database:", stats.rows[0]);
  await db.end();
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
