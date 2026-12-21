import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const cents = (name: string) => bigint(name, { mode: "number" });

export const properties = pgTable("properties", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  city: text("city").notNull().default(""),
  siret: text("siret").notNull().default(""),
  regime: text("regime").notNull().default("reel_simplifie"),
  activityStart: date("activity_start", { mode: "string" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fiscalYears = pgTable(
  "fiscal_years",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    status: text("status").notNull().default("brouillon"),
    openingBank: cents("opening_bank_cents").notNull().default(0),
    openingLoan: cents("opening_loan_cents").notNull().default(0),
    openingDeposits: cents("opening_deposits_cents").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fiscal_years_property_year").on(table.propertyId, table.year),
    check("fiscal_years_dates", sql`${table.startDate} <= ${table.endDate}`),
    check("fiscal_years_status", sql`${table.status} in ('brouillon', 'verifie', 'declare')`),
  ],
);

export const assets = pgTable(
  "assets",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    groupLabel: text("group_label").notNull().default(""),
    label: text("label").notNull(),
    category: text("category").notNull(),
    account: text("account").notNull(),
    depreciationAccount: text("depreciation_account"),
    gross: cents("gross_cents").notNull(),
    durationMonths: integer("duration_months").notNull().default(0),
    serviceDate: date("service_date", { mode: "string" }).notNull(),
    priorDepreciation: cents("prior_depreciation_cents"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assets_property_key").on(table.propertyId, table.key),
    check("assets_gross_positive", sql`${table.gross} > 0`),
    check("assets_duration", sql`${table.durationMonths} >= 0`),
  ],
);

export const carryforwards = pgTable(
  "carryforwards",
  {
    id: serial("id").primaryKey(),
    fiscalYearId: integer("fiscal_year_id")
      .notNull()
      .references(() => fiscalYears.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    originYear: integer("origin_year").notNull(),
    amount: cents("amount_cents").notNull(),
  },
  (table) => [
    uniqueIndex("carryforwards_unique").on(table.fiscalYearId, table.kind, table.originYear),
    check("carryforwards_kind", sql`${table.kind} in ('amortissement', 'deficit')`),
    check("carryforwards_positive", sql`${table.amount} > 0`),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: serial("id").primaryKey(),
    fiscalYearId: integer("fiscal_year_id")
      .notNull()
      .references(() => fiscalYears.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    label: text("label").notNull(),
    amount: cents("amount_cents").notNull(),
    account: text("account"),
    note: text("note").notNull().default(""),
    piece: text("piece").notNull().default(""),
    source: text("source").notNull().default("manuel"),
    importId: text("import_id"),
    groupId: text("group_id"),
    sourceAmount: cents("source_amount_cents"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("transactions_year_date").on(table.fiscalYearId, table.date),
    check("transactions_amount_not_zero", sql`${table.amount} <> 0`),
    check("transactions_source", sql`${table.source} in ('manuel', 'csv', 'ventilation')`),
  ],
);

export const categoryRules = pgTable("category_rules", {
  id: serial("id").primaryKey(),
  pattern: text("pattern").notNull(),
  account: text("account").notNull(),
  direction: text("direction").notNull().default("any"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Property = typeof properties.$inferSelect;
export type FiscalYear = typeof fiscalYears.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Carryforward = typeof carryforwards.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type CategoryRuleRow = typeof categoryRules.$inferSelect;
