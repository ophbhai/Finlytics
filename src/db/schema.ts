import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  plan: text('plan').notNull().default('trial'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  isConfidentialPrivate: boolean('is_confidential_private').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  ticker: text('ticker').notNull(),
  isin: text('isin'),
  sector: text('sector').notNull().default('Industrials'),
  accountingStandard: text('accounting_standard').notNull().default('Ind AS'),
  reportingBasis: text('reporting_basis').notNull().default('Consolidated'),
  currency: text('currency').notNull().default('INR'),
  unitLabel: text('unit_label').notNull().default('crore'),
  fiscalYearEnd: text('fiscal_year_end').notNull().default('March'),
  isIllustrativeDemo: boolean('is_illustrative_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const filings = pgTable('filings', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  fiscalYear: text('fiscal_year').notNull(),
  docType: text('doc_type').notNull().default('Annual Report'),
  sourceFileName: text('source_file_name').notNull(),
  sourceUrl: text('source_url'),
  reportingBasis: text('reporting_basis').notNull().default('Consolidated'),
  totalPages: integer('total_pages'),
  auditorSummary: text('auditor_summary'),
  validationStatus: text('validation_status').notNull().default('verified'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const standardItems = pgTable('standard_items', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  label: text('label').notNull(),
  statementType: text('statement_type').notNull(), // is | bs | cf | ratio
  accountingStandard: text('accounting_standard').notNull().default('Ind AS'),
  formula: text('formula'),
  formatType: text('format_type').notNull().default('currency'), // currency | percent | multiple
  isSubtotal: boolean('is_subtotal').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const lineItemsRaw = pgTable('line_items_raw', {
  id: serial('id').primaryKey(),
  filingId: integer('filing_id')
    .references(() => filings.id, { onDelete: 'cascade' })
    .notNull(),
  rawLabel: text('raw_label').notNull(),
  fiscalYear: text('fiscal_year').notNull(),
  value: doublePrecision('value').notNull(),
  unit: text('unit').notNull().default('INR crore'),
  pageNumber: integer('page_number').notNull().default(1),
  noteRef: text('note_ref'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const labelMapping = pgTable('label_mapping', {
  id: serial('id').primaryKey(),
  rawLabel: text('raw_label').notNull(),
  standardCode: text('standard_code')
    .references(() => standardItems.code, { onDelete: 'cascade' })
    .notNull(),
  accountingStandard: text('accounting_standard').notNull().default('Ind AS'),
  confidence: doublePrecision('confidence').notNull().default(1.0),
  mappedBy: text('mapped_by').notNull().default('system'),
});

export const financials = pgTable(
  'financials',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    fiscalYear: text('fiscal_year').notNull(),
    standardCode: text('standard_code').notNull(),
    value: doublePrecision('value').notNull(),
    originalValue: doublePrecision('original_value').notNull(),
    sourceLineId: integer('source_line_id').references(() => lineItemsRaw.id, {
      onDelete: 'set null',
    }),
    sourcePage: text('source_page'),
    isEdited: boolean('is_edited').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('financials_company_year_code_idx').on(
      table.companyId,
      table.fiscalYear,
      table.standardCode,
    ),
  ],
);

export const assumptionSets = pgTable(
  'assumption_sets',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    scenario: text('scenario').notNull().default('base'), // bear | base | bull | custom
    revenueGrowth: doublePrecision('revenue_growth').notNull().default(10),
    ebitdaMarginY5: doublePrecision('ebitda_margin_y5').notNull().default(20),
    daPct: doublePrecision('da_pct').notNull().default(4.5),
    capexPct: doublePrecision('capex_pct').notNull().default(5.5),
    nwcPct: doublePrecision('nwc_pct').notNull().default(12),
    taxRate: doublePrecision('tax_rate').notNull().default(25),
    wacc: doublePrecision('wacc').notNull().default(12),
    terminalGrowth: doublePrecision('terminal_growth').notNull().default(5),
    exitMultiple: doublePrecision('exit_multiple').notNull().default(12),
    currentPrice: doublePrecision('current_price').notNull().default(190),
    sharesCrore: doublePrecision('shares_crore').notNull().default(50),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('assumptions_company_idx').on(table.companyId)],
);

export const projections = pgTable('projections', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  assumptionSetId: integer('assumption_set_id')
    .references(() => assumptionSets.id, { onDelete: 'cascade' })
    .notNull(),
  scenario: text('scenario').notNull(),
  fiscalYear: text('fiscal_year').notNull(),
  revenue: doublePrecision('revenue').notNull(),
  ebitda: doublePrecision('ebitda').notNull(),
  ebitdaMargin: doublePrecision('ebitda_margin').notNull(),
  da: doublePrecision('da').notNull(),
  ebit: doublePrecision('ebit').notNull(),
  tax: doublePrecision('tax').notNull(),
  capex: doublePrecision('capex').notNull(),
  deltaNwc: doublePrecision('delta_nwc').notNull(),
  fcff: doublePrecision('fcff').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  authorEmail: text('author_email').notNull(),
  targetRef: text('target_ref').notNull(), // e.g. "rev:FY24" or "assumption:wacc"
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: jsonb('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const exportsTable = pgTable('exports', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  exportType: text('export_type').notNull(), // xlsx | pbi_xlsx | dax_md | csv | summary_md
  fileName: text('file_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiConnectors = pgTable(
  'ai_connectors',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull(), // gemini | gpt | claude | cop | cus
    encryptedKey: text('encrypted_key').notNull(),
    customEndpoint: text('custom_endpoint'),
    customModel: text('custom_model'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('ai_connectors_user_provider_idx').on(table.userId, table.provider)],
);
