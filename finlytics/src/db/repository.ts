import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import {
  aiConnectors,
  assumptionSets,
  auditLog,
  comments,
  companies,
  exportsTable,
  filings,
  financials,
  lineItemsRaw,
  projections,
  projects,
  standardItems,
  users,
  workspaces,
} from './schema.ts';
import { DEMO_COMPANIES } from '../finance/demoData.ts';
import { STATEMENT_SCHEMA, buildForecast } from '../finance/engine.ts';
import type {
  Assumptions,
  CompanyProfile,
  FinancialInputs,
  InputSeriesKey,
  SourcePageMap,
} from '../finance/types.ts';
import { encryptSecret, decryptSecret, maskApiKey } from '../server/crypto.ts';

type MemoryCompany = CompanyProfile & {
  dbId: number;
  originalInputs: FinancialInputs;
  editedKeys: string[];
};

interface MemoryWorkspace {
  user: { id: number; uid: string; email: string; displayName: string | null; plan: string };
  workspace: { id: number; name: string; isPrivate: boolean };
  companies: MemoryCompany[];
  auditLog: Array<{
    id: number;
    workspaceId: number | null;
    userId: number | null;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string | null;
    details: unknown;
    createdAt: Date;
  }>;
  comments: Array<{
    id: number;
    companyId: number;
    userId: number | null;
    authorEmail: string;
    targetRef: string;
    body: string;
    createdAt: Date;
  }>;
  exports: Array<{
    id: number;
    companyId: number;
    userId: number | null;
    exportType: string;
    fileName: string;
    createdAt: Date;
  }>;
  connectors: Map<
    string,
    { encryptedKey: string; customEndpoint: string | null; customModel: string | null; updatedAt: Date }
  >;
}

const memoryWorkspaces = new Map<string, MemoryWorkspace>();
let nextMemId = 1;

function getOrCreateMemoryWorkspace(uid: string, email: string, displayName?: string | null): MemoryWorkspace {
  let ws = memoryWorkspaces.get(uid);
  if (!ws) {
    const userId = nextMemId++;
    const workspaceId = nextMemId++;
    const seededCompanies: MemoryCompany[] = DEMO_COMPANIES.map((demo) => {
      const dbId = nextMemId++;
      return {
        ...structuredClone(demo),
        id: String(dbId),
        dbId,
        originalInputs: structuredClone(demo.inputs),
        editedKeys: [],
      };
    });
    ws = {
      user: { id: userId, uid, email, displayName: displayName ?? null, plan: 'standard' },
      workspace: {
        id: workspaceId,
        name: `${displayName || email.split('@')[0]} Workspace`,
        isPrivate: true,
      },
      companies: seededCompanies,
      auditLog: [
        {
          id: nextMemId++,
          workspaceId,
          userId,
          actorEmail: email,
          action: 'WORKSPACE_INITIALIZED',
          entityType: 'workspace',
          entityId: String(workspaceId),
          details: { seededCompanies: DEMO_COMPANIES.map((c) => c.ticker), mode: 'in-memory' },
          createdAt: new Date(),
        },
      ],
      comments: [],
      exports: [],
      connectors: new Map(),
    };
    memoryWorkspaces.set(uid, ws);
    console.warn('[AI Studio] SQL database not configured — using in-memory workspace fallback');
  }
  return ws;
}

function getMemoryCompanyOrThrow(uid: string, companyId: number) {
  const ws = memoryWorkspaces.get(uid);
  if (!ws) throw new Error('FORBIDDEN_OR_NOT_FOUND');
  const company = ws.companies.find((c) => c.dbId === companyId);
  if (!company) throw new Error('FORBIDDEN_OR_NOT_FOUND');
  return { ws, company };
}

async function ensureStandardItemsSeeded() {
  const existing = await db.select({ id: standardItems.id }).from(standardItems).limit(1);
  if (existing.length > 0) return;

  const items = STATEMENT_SCHEMA.filter((r) => Boolean(r.id)).map((r, idx) => ({
    code: r.id!,
    label: r.l,
    statementType: r.tab ?? 'ratio',
    accountingStandard: 'Ind AS',
    formula: r.e ?? null,
    formatType: r.m === 'p' ? 'percent' : r.m === 'x' ? 'multiple' : 'currency',
    isSubtotal: Boolean(r.b),
    sortOrder: idx + 1,
  }));

  await db.insert(standardItems).values(items).onConflictDoNothing();
}

async function persistCompanyToWorkspace(
  workspaceId: number,
  projectId: number | null,
  profile: CompanyProfile,
): Promise<number> {
  const [insertedCompany] = await db
    .insert(companies)
    .values({
      workspaceId,
      projectId,
      name: profile.name,
      ticker: profile.ticker,
      isin: profile.isin,
      sector: profile.sector,
      accountingStandard: profile.accountingStandard,
      reportingBasis: profile.reportingBasis,
      currency: profile.currency,
      unitLabel: profile.unitLabel,
      fiscalYearEnd: profile.fiscalYearEnd,
      isIllustrativeDemo: profile.isIllustrativeDemo,
    })
    .returning();

  const companyId = insertedCompany.id;

  let primaryFilingId: number | null = null;
  for (const f of profile.filings) {
    const [insertedFiling] = await db
      .insert(filings)
      .values({
        companyId,
        fiscalYear: f.fiscalYear,
        docType: f.docType,
        sourceFileName: f.sourceFileName,
        sourceUrl: f.sourceUrl ?? null,
        reportingBasis: profile.reportingBasis,
        totalPages: f.totalPages,
        auditorSummary: f.auditorSummary,
        validationStatus: f.validationStatus,
      })
      .returning();
    if (!primaryFilingId) primaryFilingId = insertedFiling.id;
  }

  const financialRows: Array<{
    companyId: number;
    fiscalYear: string;
    standardCode: string;
    value: number;
    originalValue: number;
    sourceLineId: number | null;
    sourcePage: string | null;
    isEdited: boolean;
  }> = [];

  for (const key of Object.keys(profile.inputs) as InputSeriesKey[]) {
    const srcPage = profile.sourcePages[key] ?? null;
    const pageNum = srcPage ? parseInt(srcPage.replace(/\D/g, ''), 10) || 1 : 1;
    const rawValues = profile.inputs[key];

    let sourceLineId: number | null = null;
    if (primaryFilingId) {
      const [rawRow] = await db
        .insert(lineItemsRaw)
        .values({
          filingId: primaryFilingId,
          rawLabel: key,
          fiscalYear: profile.years[profile.years.length - 1] ?? 'FY24',
          value: rawValues[rawValues.length - 1] ?? 0,
          unit: `${profile.currency} ${profile.unitLabel}`,
          pageNumber: pageNum,
        })
        .returning();
      sourceLineId = rawRow.id;
    }

    profile.years.forEach((year, idx) => {
      const val = rawValues[idx] ?? 0;
      financialRows.push({
        companyId,
        fiscalYear: year,
        standardCode: key,
        value: val,
        originalValue: val,
        sourceLineId,
        sourcePage: srcPage,
        isEdited: false,
      });
    });
  }

  if (financialRows.length > 0) {
    await db.insert(financials).values(financialRows);
  }

  const a = profile.assumptions;
  const [insertedAssumptions] = await db
    .insert(assumptionSets)
    .values({
      companyId,
      scenario: a.sc,
      revenueGrowth: a.g,
      ebitdaMarginY5: a.m,
      daPct: a.da,
      capexPct: a.cx,
      nwcPct: a.nwc,
      taxRate: a.tx,
      wacc: a.w,
      terminalGrowth: a.tg,
      exitMultiple: a.xm,
      currentPrice: a.px,
      sharesCrore: a.sh,
    })
    .returning();

  const fcRows = buildForecast(profile.inputs, a);
  await db.insert(projections).values(
    fcRows.map((q) => ({
      companyId,
      assumptionSetId: insertedAssumptions.id,
      scenario: a.sc,
      fiscalYear: q.y,
      revenue: q.rev,
      ebitda: q.ebitda,
      ebitdaMargin: q.mg,
      da: q.da,
      ebit: q.ebit,
      tax: q.tax,
      capex: q.capex,
      deltaNwc: q.dn,
      fcff: q.fcff,
    })),
  );

  return companyId;
}

export async function ensureUserWorkspaceAndSeed(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  if (!isDatabaseConfigured) {
    const ws = getOrCreateMemoryWorkspace(uid, email, displayName);
    return {
      user: { ...ws.user },
      workspace: {
        id: ws.workspace.id,
        ownerUserId: ws.user.id,
        name: ws.workspace.name,
        isConfidentialPrivate: ws.workspace.isPrivate,
      },
    };
  }
  try {
    await ensureStandardItemsSeeded();

    const [user] = await db
      .insert(users)
      .values({ uid, email, displayName: displayName ?? null })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: displayName ?? null },
      })
      .returning();

    let [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, user.id))
      .limit(1);

    if (!workspace) {
      [workspace] = await db
        .insert(workspaces)
        .values({
          ownerUserId: user.id,
          name: `${displayName || email.split('@')[0]} Workspace`,
          isConfidentialPrivate: true,
        })
        .returning();

      const [project] = await db
        .insert(projects)
        .values({
          workspaceId: workspace.id,
          name: 'Indian Listed Coverage',
          description: 'Private firm workspace for Ind AS financial models',
        })
        .returning();

      for (const demo of DEMO_COMPANIES) {
        await persistCompanyToWorkspace(workspace.id, project.id, demo);
      }

      await db.insert(auditLog).values({
        workspaceId: workspace.id,
        userId: user.id,
        actorEmail: email,
        action: 'WORKSPACE_INITIALIZED',
        entityType: 'workspace',
        entityId: String(workspace.id),
        details: { seededCompanies: DEMO_COMPANIES.map((c) => c.ticker) },
      });
    }

    return { user, workspace };
  } catch (error) {
    console.error('Database workspace initialization failed:', error);
    throw new Error('Database initialization failed. Please try again later.', { cause: error });
  }
}

export async function getWorkspacePayload(uid: string, email: string, displayName?: string | null) {
  if (!isDatabaseConfigured) {
    const ws = getOrCreateMemoryWorkspace(uid, email, displayName);
    return {
      user: { id: ws.user.id, email: ws.user.email, displayName: ws.user.displayName, plan: ws.user.plan },
      workspace: { ...ws.workspace },
      companies: ws.companies.map(({ originalInputs: _orig, ...rest }) => structuredClone(rest)),
      auditLog: [...ws.auditLog].slice(0, 20),
      comments: [...ws.comments].slice(0, 30),
      exports: [...ws.exports].slice(0, 20),
    };
  }
  try {
    const { user, workspace } = await ensureUserWorkspaceAndSeed(uid, email, displayName);
    const dbCompanies = await db
      .select()
      .from(companies)
      .where(eq(companies.workspaceId, workspace.id))
      .orderBy(companies.id);

    const hydratedCompanies: Array<CompanyProfile & { editedKeys: string[] }> = [];

    for (const c of dbCompanies) {
      const finRows = await db.select().from(financials).where(eq(financials.companyId, c.id));
      const [assump] = await db
        .select()
        .from(assumptionSets)
        .where(eq(assumptionSets.companyId, c.id))
        .limit(1);
      const dbFilings = await db.select().from(filings).where(eq(filings.companyId, c.id));

      const baseTemplate = DEMO_COMPANIES[0];
      const uniqueYears = Array.from(new Set(finRows.map((r) => r.fiscalYear))).sort((a, b) => {
        const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
        const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
        return na - nb;
      });
      const years =
        uniqueYears.length >= 2 ? uniqueYears : ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'];

      const inputs = (
        c.isIllustrativeDemo
          ? structuredClone(baseTemplate.inputs)
          : Object.fromEntries(
              Object.keys(baseTemplate.inputs).map((k) => [k, Array(years.length).fill(0)]),
            )
      ) as FinancialInputs;
      const sourcePages: SourcePageMap = c.isIllustrativeDemo ? { ...baseTemplate.sourcePages } : {};
      const editedKeys: string[] = [];

      for (const row of finRows) {
        const key = row.standardCode as InputSeriesKey;
        const yrIdx = years.indexOf(row.fiscalYear);
        if (yrIdx >= 0 && inputs[key]) {
          inputs[key][yrIdx] = row.value;
          if (row.sourcePage) sourcePages[key] = row.sourcePage;
          if (row.isEdited) editedKeys.push(`${key}:${yrIdx}`);
        }
      }

      const assumptions: Assumptions = assump
        ? {
            sc: assump.scenario as Assumptions['sc'],
            g: assump.revenueGrowth,
            m: assump.ebitdaMarginY5,
            da: assump.daPct,
            cx: assump.capexPct,
            nwc: assump.nwcPct,
            tx: assump.taxRate,
            w: assump.wacc,
            tg: assump.terminalGrowth,
            xm: assump.exitMultiple,
            px: assump.currentPrice,
            sh: assump.sharesCrore,
          }
        : { ...baseTemplate.assumptions };

      const sourceUrls = dbFilings
        .filter((f) => Boolean(f.sourceUrl))
        .map((f) => ({ title: f.sourceFileName, url: f.sourceUrl! }));

      hydratedCompanies.push({
        id: String(c.id),
        dbId: c.id,
        name: c.name,
        ticker: c.ticker,
        isin: c.isin ?? '',
        sector: c.sector,
        market: c.currency === 'USD' ? 'US' : 'IN',
        accountingStandard: c.accountingStandard,
        reportingBasis: c.reportingBasis,
        currency: c.currency,
        unitLabel: c.unitLabel,
        fiscalYearEnd: c.fiscalYearEnd,
        isIllustrativeDemo: c.isIllustrativeDemo,
        years,
        inputs,
        sourcePages,
        sourceUrls: sourceUrls.length > 0 ? sourceUrls : undefined,
        assumptions,
        editedKeys,
        filings: dbFilings.map((f) => ({
          fiscalYear: f.fiscalYear,
          docType: f.docType,
          sourceFileName: f.sourceFileName,
          sourceUrl: f.sourceUrl ?? undefined,
          totalPages: f.totalPages ?? 0,
          auditorSummary: f.auditorSummary ?? '',
          validationStatus: f.validationStatus,
        })),
      });
    }

    const recentAudit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.workspaceId, workspace.id))
      .orderBy(desc(auditLog.createdAt))
      .limit(20);

    const recentComments = await db
      .select()
      .from(comments)
      .orderBy(desc(comments.createdAt))
      .limit(30);

    const recentExports = await db
      .select()
      .from(exportsTable)
      .orderBy(desc(exportsTable.createdAt))
      .limit(20);

    return {
      user: { id: user.id, email: user.email, displayName: user.displayName, plan: user.plan },
      workspace: { id: workspace.id, name: workspace.name, isPrivate: workspace.isConfidentialPrivate },
      companies: hydratedCompanies,
      auditLog: recentAudit,
      comments: recentComments,
      exports: recentExports,
    };
  } catch (error) {
    console.error('Failed to fetch workspace payload:', error);
    throw new Error('Failed to load workspace data.', { cause: error });
  }
}

async function verifyCompanyAccess(uid: string, companyId: number) {
  const [row] = await db
    .select({
      companyId: companies.id,
      workspaceId: workspaces.id,
      userId: users.id,
      email: users.email,
    })
    .from(companies)
    .innerJoin(workspaces, eq(companies.workspaceId, workspaces.id))
    .innerJoin(users, eq(workspaces.ownerUserId, users.id))
    .where(and(eq(companies.id, companyId), eq(users.uid, uid)))
    .limit(1);

  if (!row) {
    throw new Error('FORBIDDEN_OR_NOT_FOUND');
  }
  return row;
}

export async function updateFinancialCellInDb(
  uid: string,
  companyId: number,
  fiscalYear: string,
  standardCode: string,
  value: number,
) {
  if (!isDatabaseConfigured) {
    const { ws, company } = getMemoryCompanyOrThrow(uid, companyId);
    const key = standardCode as InputSeriesKey;
    const yrIdx = company.years.indexOf(fiscalYear);
    if (yrIdx < 0 || !company.inputs[key]) {
      throw new Error('Line item not found');
    }
    const previous = company.inputs[key][yrIdx];
    const original = company.originalInputs[key][yrIdx];
    company.inputs[key][yrIdx] = value;
    const isEdited = Math.abs(value - original) > 1e-6;
    const editTag = `${key}:${yrIdx}`;
    company.editedKeys = company.editedKeys.filter((k) => k !== editTag);
    if (isEdited) company.editedKeys.push(editTag);
    ws.auditLog.unshift({
      id: nextMemId++,
      workspaceId: ws.workspace.id,
      userId: ws.user.id,
      actorEmail: ws.user.email,
      action: 'CELL_EDITED',
      entityType: 'financials',
      entityId: `${companyId}:${standardCode}:${fiscalYear}`,
      details: { previous, next: value, original },
      createdAt: new Date(),
    });
    return { isEdited };
  }
  try {
    const access = await verifyCompanyAccess(uid, companyId);
    const [existing] = await db
      .select()
      .from(financials)
      .where(
        and(
          eq(financials.companyId, companyId),
          eq(financials.fiscalYear, fiscalYear),
          eq(financials.standardCode, standardCode),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new Error('Line item not found');
    }

    const isEdited = Math.abs(value - existing.originalValue) > 1e-6;
    await db
      .update(financials)
      .set({ value, isEdited, updatedAt: new Date() })
      .where(eq(financials.id, existing.id));

    await db.insert(auditLog).values({
      workspaceId: access.workspaceId,
      userId: access.userId,
      actorEmail: access.email,
      action: 'CELL_EDITED',
      entityType: 'financials',
      entityId: `${companyId}:${standardCode}:${fiscalYear}`,
      details: { previous: existing.value, next: value, original: existing.originalValue },
    });

    return { isEdited };
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') throw error;
    console.error('Failed to update financial cell:', error);
    throw new Error('Failed to save cell edit.', { cause: error });
  }
}

export async function resetCompanyEditsInDb(uid: string, companyId: number) {
  if (!isDatabaseConfigured) {
    const { ws, company } = getMemoryCompanyOrThrow(uid, companyId);
    const resetCount = company.editedKeys.length;
    company.inputs = structuredClone(company.originalInputs);
    company.editedKeys = [];
    ws.auditLog.unshift({
      id: nextMemId++,
      workspaceId: ws.workspace.id,
      userId: ws.user.id,
      actorEmail: ws.user.email,
      action: 'EDITS_RESET',
      entityType: 'company',
      entityId: String(companyId),
      details: { resetCount },
      createdAt: new Date(),
    });
    return;
  }
  try {
    const access = await verifyCompanyAccess(uid, companyId);
    const rows = await db.select().from(financials).where(eq(financials.companyId, companyId));
    for (const r of rows) {
      if (r.isEdited || r.value !== r.originalValue) {
        await db
          .update(financials)
          .set({ value: r.originalValue, isEdited: false, updatedAt: new Date() })
          .where(eq(financials.id, r.id));
      }
    }
    await db.insert(auditLog).values({
      workspaceId: access.workspaceId,
      userId: access.userId,
      actorEmail: access.email,
      action: 'EDITS_RESET',
      entityType: 'company',
      entityId: String(companyId),
      details: { resetCount: rows.filter((r) => r.isEdited).length },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') throw error;
    console.error('Failed to reset company edits:', error);
    throw new Error('Failed to reset edits.', { cause: error });
  }
}

export async function updateAssumptionsInDb(
  uid: string,
  companyId: number,
  assumptions: Assumptions,
  inputs: FinancialInputs,
) {
  if (!isDatabaseConfigured) {
    const { ws, company } = getMemoryCompanyOrThrow(uid, companyId);
    company.assumptions = { ...assumptions };
    void inputs;
    ws.auditLog.unshift({
      id: nextMemId++,
      workspaceId: ws.workspace.id,
      userId: ws.user.id,
      actorEmail: ws.user.email,
      action: 'ASSUMPTIONS_UPDATED',
      entityType: 'assumption_sets',
      entityId: String(companyId),
      details: assumptions,
      createdAt: new Date(),
    });
    return;
  }
  try {
    const access = await verifyCompanyAccess(uid, companyId);
    const [updated] = await db
      .insert(assumptionSets)
      .values({
        companyId,
        scenario: assumptions.sc,
        revenueGrowth: assumptions.g,
        ebitdaMarginY5: assumptions.m,
        daPct: assumptions.da,
        capexPct: assumptions.cx,
        nwcPct: assumptions.nwc,
        taxRate: assumptions.tx,
        wacc: assumptions.w,
        terminalGrowth: assumptions.tg,
        exitMultiple: assumptions.xm,
        currentPrice: assumptions.px,
        sharesCrore: assumptions.sh,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: assumptionSets.companyId,
        set: {
          scenario: assumptions.sc,
          revenueGrowth: assumptions.g,
          ebitdaMarginY5: assumptions.m,
          daPct: assumptions.da,
          capexPct: assumptions.cx,
          nwcPct: assumptions.nwc,
          taxRate: assumptions.tx,
          wacc: assumptions.w,
          terminalGrowth: assumptions.tg,
          exitMultiple: assumptions.xm,
          currentPrice: assumptions.px,
          sharesCrore: assumptions.sh,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db.delete(projections).where(eq(projections.companyId, companyId));
    const fcRows = buildForecast(inputs, assumptions);
    await db.insert(projections).values(
      fcRows.map((q) => ({
        companyId,
        assumptionSetId: updated.id,
        scenario: assumptions.sc,
        fiscalYear: q.y,
        revenue: q.rev,
        ebitda: q.ebitda,
        ebitdaMargin: q.mg,
        da: q.da,
        ebit: q.ebit,
        tax: q.tax,
        capex: q.capex,
        deltaNwc: q.dn,
        fcff: q.fcff,
      })),
    );

    await db.insert(auditLog).values({
      workspaceId: access.workspaceId,
      userId: access.userId,
      actorEmail: access.email,
      action: 'ASSUMPTIONS_UPDATED',
      entityType: 'assumption_sets',
      entityId: String(companyId),
      details: assumptions,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') throw error;
    console.error('Failed to update assumptions:', error);
    throw new Error('Failed to save assumptions.', { cause: error });
  }
}

export async function saveUploadedCompanyInDb(
  uid: string,
  email: string,
  profile: CompanyProfile,
): Promise<number> {
  if (!isDatabaseConfigured) {
    const ws = getOrCreateMemoryWorkspace(uid, email);
    const dbId = nextMemId++;
    ws.companies.push({
      ...structuredClone(profile),
      id: String(dbId),
      dbId,
      originalInputs: structuredClone(profile.inputs),
      editedKeys: [],
    });
    ws.auditLog.unshift({
      id: nextMemId++,
      workspaceId: ws.workspace.id,
      userId: ws.user.id,
      actorEmail: email,
      action: 'FILING_INGESTED',
      entityType: 'company',
      entityId: String(dbId),
      details: { name: profile.name, ticker: profile.ticker },
      createdAt: new Date(),
    });
    return dbId;
  }
  try {
    const { user, workspace } = await ensureUserWorkspaceAndSeed(uid, email);
    const companyId = await persistCompanyToWorkspace(workspace.id, null, profile);
    await db.insert(auditLog).values({
      workspaceId: workspace.id,
      userId: user.id,
      actorEmail: email,
      action: 'FILING_INGESTED',
      entityType: 'company',
      entityId: String(companyId),
      details: { name: profile.name, ticker: profile.ticker },
    });
    return companyId;
  } catch (error) {
    console.error('Failed to persist uploaded company:', error);
    throw new Error('Failed to save uploaded filing.', { cause: error });
  }
}

export async function addCommentInDb(
  uid: string,
  companyId: number,
  targetRef: string,
  body: string,
) {
  if (!isDatabaseConfigured) {
    const { ws } = getMemoryCompanyOrThrow(uid, companyId);
    const inserted = {
      id: nextMemId++,
      companyId,
      userId: ws.user.id,
      authorEmail: ws.user.email,
      targetRef,
      body,
      createdAt: new Date(),
    };
    ws.comments.unshift(inserted);
    return inserted;
  }
  try {
    const access = await verifyCompanyAccess(uid, companyId);
    const [inserted] = await db
      .insert(comments)
      .values({
        companyId,
        userId: access.userId,
        authorEmail: access.email,
        targetRef,
        body,
      })
      .returning();
    return inserted;
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') throw error;
    console.error('Failed to add comment:', error);
    throw new Error('Failed to post comment.', { cause: error });
  }
}

export async function recordExportInDb(
  uid: string,
  companyId: number,
  exportType: string,
  fileName: string,
) {
  if (!isDatabaseConfigured) {
    const { ws } = getMemoryCompanyOrThrow(uid, companyId);
    const inserted = {
      id: nextMemId++,
      companyId,
      userId: ws.user.id,
      exportType,
      fileName,
      createdAt: new Date(),
    };
    ws.exports.unshift(inserted);
    ws.auditLog.unshift({
      id: nextMemId++,
      workspaceId: ws.workspace.id,
      userId: ws.user.id,
      actorEmail: ws.user.email,
      action: 'MODEL_EXPORTED',
      entityType: 'exports',
      entityId: String(inserted.id),
      details: { exportType, fileName },
      createdAt: new Date(),
    });
    return inserted;
  }
  try {
    const access = await verifyCompanyAccess(uid, companyId);
    const [inserted] = await db
      .insert(exportsTable)
      .values({
        companyId,
        userId: access.userId,
        exportType,
        fileName,
      })
      .returning();
    await db.insert(auditLog).values({
      workspaceId: access.workspaceId,
      userId: access.userId,
      actorEmail: access.email,
      action: 'MODEL_EXPORTED',
      entityType: 'exports',
      entityId: String(inserted.id),
      details: { exportType, fileName },
    });
    return inserted;
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN_OR_NOT_FOUND') throw error;
    console.error('Failed to record export:', error);
    throw new Error('Failed to log export.', { cause: error });
  }
}

export async function upsertAiConnectorInDb(
  uid: string,
  email: string,
  provider: string,
  apiKey: string,
  customEndpoint?: string,
  customModel?: string,
) {
  if (!isDatabaseConfigured) {
    const ws = getOrCreateMemoryWorkspace(uid, email);
    ws.connectors.set(provider, {
      encryptedKey: encryptSecret(apiKey),
      customEndpoint: customEndpoint ?? null,
      customModel: customModel ?? null,
      updatedAt: new Date(),
    });
    return { provider, maskedHint: maskApiKey(apiKey) };
  }
  try {
    const { user } = await ensureUserWorkspaceAndSeed(uid, email);
    const encryptedKey = encryptSecret(apiKey);
    await db
      .insert(aiConnectors)
      .values({
        userId: user.id,
        provider,
        encryptedKey,
        customEndpoint: customEndpoint ?? null,
        customModel: customModel ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [aiConnectors.userId, aiConnectors.provider],
        set: {
          encryptedKey,
          customEndpoint: customEndpoint ?? null,
          customModel: customModel ?? null,
          updatedAt: new Date(),
        },
      });
    return { provider, maskedHint: maskApiKey(apiKey) };
  } catch (error) {
    console.error('Failed to store AI connector:', error);
    throw new Error('Failed to store connector credentials.', { cause: error });
  }
}

export async function listAiConnectorsInDb(uid: string, email: string) {
  if (!isDatabaseConfigured) {
    const ws = getOrCreateMemoryWorkspace(uid, email);
    return Array.from(ws.connectors.entries()).map(([provider, r]) => ({
      provider,
      hasKey: Boolean(r.encryptedKey),
      customEndpoint: r.customEndpoint,
      customModel: r.customModel,
      updatedAt: r.updatedAt,
    }));
  }
  try {
    const { user } = await ensureUserWorkspaceAndSeed(uid, email);
    const rows = await db.select().from(aiConnectors).where(eq(aiConnectors.userId, user.id));
    return rows.map((r) => ({
      provider: r.provider,
      hasKey: Boolean(r.encryptedKey),
      customEndpoint: r.customEndpoint,
      customModel: r.customModel,
      updatedAt: r.updatedAt,
    }));
  } catch (error) {
    console.error('Failed to list AI connectors:', error);
    throw new Error('Failed to list AI connectors.', { cause: error });
  }
}

export async function getDecryptedConnectorForUser(uid: string, provider: string) {
  if (!isDatabaseConfigured) {
    const ws = memoryWorkspaces.get(uid);
    const row = ws?.connectors.get(provider);
    if (!row) return null;
    try {
      return {
        apiKey: decryptSecret(row.encryptedKey),
        customEndpoint: row.customEndpoint,
        customModel: row.customModel,
      };
    } catch {
      return null;
    }
  }
  try {
    const [row] = await db
      .select({
        encryptedKey: aiConnectors.encryptedKey,
        customEndpoint: aiConnectors.customEndpoint,
        customModel: aiConnectors.customModel,
      })
      .from(aiConnectors)
      .innerJoin(users, eq(aiConnectors.userId, users.id))
      .where(and(eq(users.uid, uid), eq(aiConnectors.provider, provider)))
      .limit(1);

    if (!row) return null;
    return {
      apiKey: decryptSecret(row.encryptedKey),
      customEndpoint: row.customEndpoint,
      customModel: row.customModel,
    };
  } catch (error) {
    console.error('Failed to decrypt AI connector:', error);
    return null;
  }
}
