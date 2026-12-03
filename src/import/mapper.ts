import { Dataset, EntityType, FieldKey, FIELD_MAP, SourceRef, UnitKey, emptyDataset } from '../engine/fields';
import { ParsedRow } from './rows';
import { normLabel } from './numbers';
import { Ctx, RULES, Rule, Section, SKIP_PREFIX, Sub, Target } from './rules';
import { detectCompany, detectCurrency, detectEntity, detectPeriodMonths, detectUnit, sectionOf, subOf } from './detect';

export interface Match {
  field: FieldKey;
  cur: number;
  pri: number;
  how: SourceRef['how'];
  label: string;
  parts?: string[];
  page?: number;
  rowIdx?: number;
}

export interface ImportMeta {
  format: string;
  fileName?: string;
  entity: EntityType;
  entityAuto: boolean;
  entityScores?: Record<EntityType, number>;
  islamic: boolean;
  unit: UnitKey;
  unitEvidence?: string;
  currency: string;
  periodMonths: number;
  labels: [string, string];
  reversedColumns: boolean;
  company?: string;
  pages?: number;
  sectionsFound: Section[];
  skippedDuplicates: Section[];
  ocrPages?: number[];
  rowCount: number;
}

export interface ImportResult {
  dataset: Dataset;
  matches: Match[];
  unmatched: ParsedRow[];
  warnings: string[];
  meta: ImportMeta;
  rows: ParsedRow[];
}

interface Entry {
  vals: number[];
  label: string;
  page?: number;
  score: number;
  sign: Rule['sign'];
  rowIdx: number;
  norm: string;
}

export interface MapOptions {
  entity?: EntityType;
  format: string;
  fileName?: string;
  text?: string;
  pages?: number;
  unit?: UnitKey;
}

const STATEMENTS: Section[] = ['BS', 'IS', 'CF'];

function ruleTarget(r: Rule, c: Ctx): Target | null {
  return typeof r.f === 'function' ? r.f(c) : r.f;
}

function rulePr(r: Rule, norm: string): number {
  return typeof r.pr === 'function' ? r.pr(norm) : r.pr ?? 10;
}

export function findRule(norm: string, c: Ctx, confirmedDoc: boolean): Rule | null {
  return findRules(norm, c, confirmedDoc)[0] ?? null;
}

/** All rules that apply to the label, honouring `cont` chaining. */
export function findRules(norm: string, c: Ctx, confirmedDoc: boolean): Rule[] {
  const out: Rule[] = [];
  const softSection = c.section === 'NOTES' || c.section === 'OTHER' || c.section === 'EQ';
  for (const r of RULES) {
    if (r.ent && !r.ent.includes(c.entity)) continue;
    if (r.when && !r.when(c)) continue;
    if (r.sec && c.section) {
      if (softSection) {
        if (r.mode === 'part' && confirmedDoc && !r.notes) continue;
      } else if (!r.sec.includes(c.section)) continue;
    }
    if (r.sub && c.sub !== null && !r.sub.includes(c.sub)) continue;
    if (!r.re.test(norm)) continue;
    if (r.ex && r.ex.test(norm)) continue;
    out.push(r);
    if (!r.cont) break;
  }
  return out;
}

const CONNECTOR = /\b(of|and|to|for|in|from|on|the|with|by|at|or|against|under|including)$|[-–,&(\/]$/i;
const isYearValue = (v: number) => Number.isInteger(v) && v >= 1990 && v <= 2100;

/** Join labels that wrapped onto the next line (common in PDFs made from Word tables). */
export function mergeWrapped(rows: ParsedRow[]): ParsedRow[] {
  const out: ParsedRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r: ParsedRow = { ...rows[i] };
    while (i + 1 < rows.length) {
      const n = rows[i + 1];
      // label on one line, its numbers alone on the next (bold cells in Word tables, wrapped PDF cells)
      if (r.label && !r.values.length && !r.years && !n.label && n.values.length && n.page === r.page && !sectionOf(r.norm)) {
        r.values = n.values; r.raw += ' ' + n.raw; i++;
        break;
      }
      if (n.values.length || n.years || !n.label || n.page !== r.page || n.sheet !== r.sheet || n.label.length > 60) break;
      if (r.years) break;
      if (!r.label) {
        // numbers printed slightly above their label (skewed scans, vertically-centred cells)
        if (r.values.length && !sectionOf(n.norm) && subOf(n.norm) === undefined) { r.label = n.label; r.norm = n.norm; r.raw = `${n.raw} ${r.raw}`; i++; }
        break;
      }
      const joined = normLabel(`${r.label} ${n.label}`);
      if (!r.values.length) {
        // two short label-only lines that together form a heading ("Non-current" + "liabilities")
        if (r.label.length < 40 && (sectionOf(joined) || subOf(joined) !== undefined) && !sectionOf(r.norm) && subOf(r.norm) === undefined && !sectionOf(n.norm) && subOf(n.norm) === undefined) {
          r.label = `${r.label} ${n.label}`; r.norm = joined; r.raw += ' ' + n.raw; i++; continue;
        }
        break;
      }
      if (sectionOf(n.norm) || subOf(n.norm) !== undefined) break;
      const connector = CONNECTOR.test(r.label.trim());
      const lowerStart = /^[a-z(]/.test(n.label.trim());
      if (!connector && !lowerStart) break;
      r.label = `${r.label} ${n.label}`; r.norm = joined; r.raw += ' ' + n.raw; r.narrative = r.narrative && false;
      i++;
    }
    out.push(r);
  }
  return out;
}

export function mapRows(rowsIn: ParsedRow[], opts: MapOptions): ImportResult {
  const rows = mergeWrapped(rowsIn);
  const text = opts.text ?? rows.map((r) => r.raw).join('\n');
  const det = detectEntity(text);
  const entity = opts.entity ?? det.entity;
  const islamic = entity === 'bank' && det.islamic;
  // Units: prefer what the statements themselves declare (first rows after each statement heading).
  const unitLines: string[] = [];
  {
    let near = 99;
    rows.forEach((r, i) => {
      const s = r.values.length <= 1 ? sectionOf(r.norm, !!r.sheet && r.label === r.sheet) : null;
      if (s) {
        near = s === 'BS' || s === 'IS' || s === 'CF' ? 0 : 99;
        if (near === 0) for (let k = Math.max(0, i - 4); k < i; k++) unitLines.push(rows[k].raw);
      } else near++;
      if (near <= 8) unitLines.push(r.raw);
    });
  }
  const stmtUnit = detectUnit(unitLines.join('\n'));
  const unitDet = stmtUnit.unit !== '1' || unitLines.length > 6 ? stmtUnit : detectUnit(text);
  const unit = opts.unit ?? unitDet.unit;

  const totals = new Map<Target, Entry>();
  const parts = new Map<Target, Entry[]>();
  const matchedRows = new Set<number>();
  const secStats: Record<string, { matched: number; ignored: boolean; confirmed: boolean }> = {};
  const secReversed: Partial<Record<Section | 'GLOBAL', boolean>> = {};
  let labels: [string, string] | null = null;
  const secYears: Partial<Record<Section | 'GLOBAL', { years: number[]; labels: string[] }>> = {};
  let extraLabels: string[] = [];
  let labelsFromStatement = false;
  const sectionsFound = new Set<Section>();
  const skipped = new Set<Section>();

  // Pre-pass: does this document have confirmed statement sections (heading followed by a period header row)?
  let confirmedDoc = false;
  {
    let sec: Section | null = null;
    let since = 99;
    for (const r of rows) {
      const s = r.values.length <= 1 && !r.years && (!r.values.length || Math.abs(r.values[0]) < 1000 || isYearValue(r.values[0])) ? sectionOf(r.norm, !!r.sheet && r.heading && r.values.length === 0 && r.label === r.sheet) : null;
      if (s) { sec = s; since = 0; continue; }
      since++;
      if (r.years && sec && STATEMENTS.includes(sec) && since <= 25) confirmedDoc = true;
    }
  }

  let section: Section | null = null;
  let sub: Sub = null;
  let sinceHeading = 99;
  let prev: ParsedRow | null = null;
  const unmatched: ParsedRow[] = [];
  const valuedRows = rows.filter((r) => r.values.length > 0);
  const twoColShare = valuedRows.length ? valuedRows.filter((r) => r.values.length >= 2).length / valuedRows.length : 0;

  for (const r of rows) {
    sinceHeading++;
    // period header row
    if (r.years && r.years.length >= 2) {
      const y0 = r.years[0], y1 = r.years[1];
      const rev = y0 > 0 && y1 > 0 && y0 < y1;
      const key = section ?? 'GLOBAL';
      if (secReversed[key] === undefined) secReversed[key] = rev;
      if (secReversed.GLOBAL === undefined) secReversed.GLOBAL = rev;
      if (section && STATEMENTS.includes(section) && sinceHeading <= 25) {
        secStats[section] = secStats[section] || { matched: 0, ignored: false, confirmed: false };
        secStats[section].confirmed = true;
      }
      const yl = r.yearLabels!;
      let l: [string, string] = rev ? [yl[1], yl[0]] : [yl[0], yl[1]];
      if (r.years.length >= 3 && r.years.every((y) => y > 0)) {
        const o = r.years.map((y, i) => ({ y, l: yl[i] })).sort((a, b) => b.y - a.y);
        l = [o[0].l, o[1].l];
      }
      secYears[key] = { years: r.years, labels: yl };
      if (r.years.length >= 3 && new Set(r.years).size === r.years.length && section && STATEMENTS.includes(section) && !extraLabels.length) {
        const order = r.years.map((y, i) => ({ y, l: yl[i] })).sort((a, b) => b.y - a.y);
        extraLabels = order.slice(2).map((o) => o.l);
      }
      const inStmt = !!section && STATEMENTS.includes(section);
      if (!labels || (inStmt && !labelsFromStatement)) { labels = l; labelsFromStatement = inStmt; }
      prev = null;
      continue;
    }

    // section headings (allow a stray page number)
    const isSheetHeading = !!r.sheet && r.heading && r.values.length === 0 && r.label === r.sheet;
    if (r.values.length <= 1 && (r.values.length === 0 || Math.abs(r.values[0]) < 1000 || isYearValue(r.values[0]))) {
      const s = sectionOf(r.norm, isSheetHeading);
      if (s) {
        const st = (secStats[s] = secStats[s] || { matched: 0, ignored: false, confirmed: false });
        if (st.matched >= 3 && section !== s) { st.ignored = true; skipped.add(s); }
        section = s;
        sub = null;
        sinceHeading = 0;
        sectionsFound.add(s);
        prev = null;
        continue;
      }
    }

    const so = subOf(r.norm);
    if (r.values.length === 0 && !r.pcts) {
      if (so === 'end') sub = null;
      else if (so !== undefined) sub = so;
      prev = r.label && !r.narrative && r.norm.length < 80 ? r : null;
      continue;
    }
    if (section && secStats[section]?.ignored) { prev = null; continue; }
    if (r.narrative) { prev = null; continue; }

    let norm = r.norm;
    let label = r.label;
    if (!norm && prev) { norm = prev.norm; label = prev.label; }
    if (!norm || SKIP_PREFIX.test(norm)) { prev = null; continue; }

    const ctx: Ctx = { entity, islamic, section, sub };
    let rules = findRules(norm, ctx, confirmedDoc);
    if (!rules.length && prev && prev.idx === r.idx - 1) {
      const joined = `${prev.norm} ${norm}`;
      rules = findRules(joined, ctx, confirmedDoc);
      if (rules.length) { norm = joined; label = `${prev.label} ${label}`; }
    }
    if (so === 'end') sub = null;
    else if (so) sub = so;
    prev = null;

    if (!rules.length) {
      if (r.values.some((v) => v !== 0) && norm.length >= 3) unmatched.push({ ...r, label, norm });
      continue;
    }

    const reversed = secReversed[section ?? 'GLOBAL'] ?? secReversed.GLOBAL ?? false;
    let v0 = r.values[0] ?? 0;
    let v1 = r.values.length >= 2 ? r.values[1] : 0;
    if (reversed && r.values.length >= 2) { const t = v0; v0 = v1; v1 = t; }
    let vals = [v0, v1];
    const hdr = secYears[section ?? 'GLOBAL'];
    const statementish = !section || STATEMENTS.includes(section);
    if (statementish && hdr && hdr.years.length >= 3 && r.values.length === hdr.years.length && new Set(hdr.years).size === hdr.years.length) {
      const order = hdr.years.map((y, i) => ({ y, i })).sort((a, b) => b.y - a.y);
      vals = order.map((o) => r.values[o.i]);
    }

    const inStmt = !!section && STATEMENTS.includes(section);
    const confirmed = inStmt && !!secStats[section!]?.confirmed;
    const soft = section === 'NOTES' || section === 'OTHER' || section === 'EQ';

    for (const rule of rules) {
      const target = ruleTarget(rule, ctx);
      if (!target || target === 'skip') continue;
      let score = rulePr(rule, norm);
      score += confirmed ? 25 : inStmt ? 8 : 0;
      if (soft && !rule.notes) score -= 30;
      if (r.values.length >= 2) score += 4;
      else if (twoColShare > 0.6) score -= 6;
      let ev = vals;
      if (rule.usePct) {
        const fromPct = r.pcts && r.pcts.length ? r.pcts : r.values.every((x) => Math.abs(x) < 100) ? r.values.map((x) => x / 100) : null;
        if (!fromPct) continue;
        ev = reversed && fromPct.length >= 2 ? [fromPct[1], fromPct[0]] : fromPct.slice(0, 2);
      }
      const e: Entry = { vals: ev, label, page: r.page, score, sign: rule.sign, rowIdx: r.idx, norm };
      if (rule.mode === 'total') {
        const old = totals.get(target);
        if (!old || e.score > old.score) totals.set(target, e);
      } else {
        if (confirmedDoc && !confirmed && !(section === null) && !rule.notes) {
          // parts outside confirmed statements are noise when the doc has real statements
          if (soft || !inStmt) continue;
        }
        const list = parts.get(target) || [];
        if (!list.some((x) => x.norm === norm)) list.push(e);
        parts.set(target, list);
      }
      matchedRows.add(r.idx);
      if (section) {
        secStats[section] = secStats[section] || { matched: 0, ignored: false, confirmed: false };
        secStats[section].matched++;
      }
    }
  }

  // ---- sign convention: are expenses printed as negatives? ----
  let neg = 0, pos = 0;
  for (const k of ['cogs', 'opex', 'interestExpense', 'tax', 'loanLossProvision'] as Target[]) {
    const all = [...(totals.get(k) ? [totals.get(k)!] : []), ...(parts.get(k) || [])];
    for (const e of all) { if (e.vals[0] < 0) neg++; else if (e.vals[0] > 0) pos++; }
  }
  const expNeg = neg > pos;
  const applySign = (v: number, s: Rule['sign']) => (s === 'abs' ? Math.abs(v) : s === 'expense' ? (expNeg ? -v : v) : v);

  // ---- resolve totals vs parts (every period column) ----
  type Resolved = { vals: number[]; how: SourceRef['how']; label: string; parts?: string[]; page?: number; rowIdx?: number };
  const res = new Map<Target, Resolved>();
  const keys = new Set<Target>([...totals.keys(), ...parts.keys()]);
  const addVec = (a: number[], b: number[]) => { const n = Math.max(a.length, b.length); const o: number[] = []; for (let i = 0; i < n; i++) o.push((a[i] ?? 0) + (b[i] ?? 0)); return o; };
  for (const k of keys) {
    const t = totals.get(k);
    const ps = parts.get(k);
    if (t) res.set(k, { vals: t.vals.map((v) => applySign(v, t.sign)), how: 'total', label: t.label, page: t.page, rowIdx: t.rowIdx });
    else if (ps && ps.length) {
      res.set(k, {
        vals: ps.reduce((acc, e) => addVec(acc, e.vals.map((v) => applySign(v, e.sign))), [] as number[]),
        how: ps.length > 1 ? 'sum' : 'total',
        label: ps.length > 1 ? `${ps.length} lines` : ps[0].label,
        parts: ps.map((e) => e.label),
        page: ps[0].page,
        rowIdx: ps[0].rowIdx,
      });
    }
  }
  const N = Math.max(2, ...[...res.values()].map((r) => r.vals.length));
  const idx = Array.from({ length: N }, (_, i) => i);
  const get = (k: Target) => res.get(k);
  const num = (k: Target, i: number) => res.get(k)?.vals[i] ?? 0;
  const setDerived = (k: Target, vals: number[], label: string) => res.set(k, { vals, how: 'derived', label });
  const derivedVec = (f: (i: number) => number) => idx.map(f);

  // ---- post-processing: plugs & derived lines ----
  if (entity === 'corporate') {
    if (get('totalCurrentAssetsR') && (num('cash', 0) || num('receivables', 0) || num('inventory', 0))) {
      const v = derivedVec((i) => num('totalCurrentAssetsR', i) - num('cash', i) - num('receivables', i) - num('inventory', i));
      if (v[0] >= 0 && v[1] >= 0) setDerived('otherCurrentAssets', v.map((x) => Math.max(0, x)), 'Total current assets − cash − receivables − inventory');
    }
    if (!totals.get('nonCurrentAssets') && get('totalAssetsR') && get('totalCurrentAssetsR')) {
      setDerived('nonCurrentAssets', derivedVec((i) => num('totalAssetsR', i) - num('totalCurrentAssetsR', i)), 'Total assets − total current assets');
    }
    if (get('totalCurrentLiabilitiesR')) {
      const v = derivedVec((i) => num('totalCurrentLiabilitiesR', i) - num('payables', i) - num('shortTermDebt', i));
      if (v[0] >= 0 && v[1] >= 0) setDerived('otherCurrentLiabilities', v.map((x) => Math.max(0, x)), 'Total current liabilities − payables − short-term borrowings');
    }
    if (get('tmpNCL')) {
      const v = derivedVec((i) => num('tmpNCL', i) - num('longTermDebt', i));
      if (v[0] >= 0 && v[1] >= 0) setDerived('otherNonCurrentLiabilities', v.map((x) => Math.max(0, x)), 'Total non-current liabilities − long-term borrowings');
      if (!get('totalLiabilitiesR') && get('totalCurrentLiabilitiesR')) {
        setDerived('totalLiabilitiesR', derivedVec((i) => num('tmpNCL', i) + num('totalCurrentLiabilitiesR', i)), 'Current + non-current liabilities');
      }
    }
  }
  if (entity === 'bank') {
    if (get('tmpNII')) {
      if (!get('interestIncome') && get('interestExpense')) setDerived('interestIncome', derivedVec((i) => num('tmpNII', i) + num('interestExpense', i)), 'Net interest income + interest expense');
      else if (get('interestIncome') && !get('interestExpense')) setDerived('interestExpense', derivedVec((i) => num('interestIncome', i) - num('tmpNII', i)), 'Interest income − net interest income');
    }
    if (get('tmpTOI') && get('interestIncome')) {
      const v = derivedVec((i) => num('tmpTOI', i) - (num('interestIncome', i) - num('interestExpense', i)));
      if (v[0] >= 0) setDerived('nonInterestIncome', v.map((x) => Math.max(0, x)), 'Total operating income − net interest income');
    }
    if (get('tmpBankLiquid') || (!get('cash') && get('tmpCashSub'))) {
      const hasCash = !!get('cash');
      setDerived('cash', derivedVec((i) => (hasCash ? num('cash', i) : num('tmpCashSub', i)) + num('tmpBankLiquid', i)), 'Cash + balances with other banks + money at call');
    }
    if (!get('regulatoryCapital') && (get('tmpTier1') || get('tmpTier2'))) {
      setDerived('regulatoryCapital', derivedVec((i) => num('tmpTier1', i) + num('tmpTier2', i)), 'Tier 1 + Tier 2 capital');
    }
  }
  if (entity === 'mfi') {
    if (get('tmpTotalIncome') && get('interestIncome')) {
      const v = derivedVec((i) => num('tmpTotalIncome', i) - num('interestIncome', i));
      if (v[0] >= 0) setDerived('nonInterestIncome', v.map((x) => Math.max(0, x)), 'Total income − service charge income');
    }
    if (get('tmpTotalExpenditure')) {
      const v = derivedVec((i) => num('tmpTotalExpenditure', i) - num('interestExpense', i) - num('loanLossProvision', i) - num('tax', i));
      if (v[0] > 0) setDerived('opex', v.map((x) => Math.max(0, x)), 'Total expenditure − financial cost − provision');
    }
  }
  if (!get('equity') && (get('equityPart') || get('retainedEarnings'))) {
    setDerived('equity', derivedVec((i) => num('equityPart', i) + num('retainedEarnings', i)), 'Share capital + reserves + retained earnings');
  }

  // ---- assemble dataset ----
  const ds = emptyDataset(entity);
  ds.unit = unit;
  ds.currency = detectCurrency(text);
  ds.periodMonths = detectPeriodMonths(text);
  ds.islamic = islamic;
  const company = detectCompany(rows);
  ds.company = company || (opts.fileName ? opts.fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ') : 'Imported company');
  if (labels) { ds.current.label = labels[0]; ds.prior.label = labels[1]; }
  const histCount = Math.min(extraLabels.length, N - 2);
  ds.history = Array.from({ length: histCount }, (_, i) => ({ label: extraLabels[i], v: {} }));
  const matches: Match[] = [];
  for (const [k, r] of res) {
    if (!(k in FIELD_MAP)) continue;
    const fk = k as FieldKey;
    if (!FIELD_MAP[fk].entities.includes(entity)) continue;
    const cur = r.vals[0] ?? 0, pri = r.vals[1] ?? 0;
    ds.current.v[fk] = cur;
    ds.prior.v[fk] = pri;
    for (let h = 0; h < histCount; h++) if (r.vals[2 + h] !== undefined) ds.history[h].v[fk] = r.vals[2 + h];
    ds.sources![fk] = { text: r.label, page: r.page, how: r.how, parts: r.parts };
    matches.push({ field: fk, cur, pri, how: r.how, label: r.label, parts: r.parts, page: r.page, rowIdx: r.rowIdx });
  }
  ds.history = ds.history.filter((p) => Object.keys(p.v).length >= 3);
  if (!ds.history.length) delete ds.history;

  const warnings: string[] = [];
  if (!matches.length) warnings.push('No financial statement line items were recognised. Check that the file contains the statements as text or tables (not images), or assign lines manually below.');
  else if (matches.length < 6) warnings.push(`Only ${matches.length} line items were recognised. Review the unmatched lines below and assign the important ones.`);
  if (skipped.size) warnings.push(`A second set of ${[...skipped].map((s) => ({ BS: 'balance sheet', IS: 'income statement', CF: 'cash flow', EQ: 'equity', NOTES: 'notes', OTHER: 'summary' }[s])).join(', ')} statements was found and skipped. The first (usually consolidated) set was used.`);
  if (secReversed.GLOBAL) warnings.push('Columns were ordered oldest-first in the source; they were swapped so “current” is the latest period.');
  if (expNeg) warnings.push('Expenses were printed as negative numbers (in brackets); they were converted to positive amounts.');
  if (ds.periodMonths !== 12) warnings.push(`This looks like an interim report (${ds.periodMonths} months). Flow ratios will be annualised; check the period setting.`);
  if (!labels) warnings.push('Period columns (years) were not detected; the first number column is treated as the current period.');
  if (ds.history?.length) warnings.push(`${ds.history.length + 2} years of figures were found (${[ds.current.label, ds.prior.label, ...ds.history.map((h) => h.label)].join(', ')}). See the Trends tab.`);

  return {
    dataset: ds,
    matches: matches.sort((a, b) => FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field)),
    unmatched: unmatched.slice(0, 400),
    warnings,
    meta: {
      format: opts.format,
      fileName: opts.fileName,
      entity,
      entityAuto: !opts.entity,
      entityScores: det.scores,
      islamic,
      unit,
      unitEvidence: unitDet.evidence,
      currency: ds.currency,
      periodMonths: ds.periodMonths,
      labels: [ds.current.label, ds.prior.label],
      reversedColumns: !!secReversed.GLOBAL,
      company,
      pages: opts.pages,
      sectionsFound: [...sectionsFound],
      skippedDuplicates: [...skipped],
      rowCount: rows.length,
    },
    rows,
  };
}

const FIELD_ORDER: FieldKey[] = Object.keys(FIELD_MAP) as FieldKey[];
