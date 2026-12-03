import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX, expected, imp } from './helpers';
import { importPastedText, PdfPasswordError, remap } from '../src/import';
import { parseAmount, yearOf } from '../src/import/numbers';
import { parseRow } from '../src/import/rows';

function expectFields(v: Record<string, number | undefined>, exp: Record<string, number>, label: string) {
  const bad: string[] = [];
  for (const [k, e] of Object.entries(exp)) {
    const got = v[k] ?? 0;
    if (Math.abs(got - e) > Math.max(1, Math.abs(e) * 1e-9)) bad.push(`${k}: expected ${e}, got ${got}`);
  }
  expect(bad, `${label}\n${bad.join('\n')}`).toEqual([]);
}

describe('number parsing', () => {
  test.each([
    ['1,234,567', 1234567], ['(1,234)', -1234], ['12,34,56,789', 123456789], ['-', 0], ['—', 0], ['1,234-', -1234],
    ['Tk. 5,000', 5000], ['৫৬,৪০,০০,০০০', 564000000], ['(৯০,০০,০০০)', -9000000], ['−250', -250], ['3.91', 3.91], ['1,2,3', null], ['abc', null],
  ])('%s', (s, n) => expect(parseAmount(s)).toBe(n));
  test('years', () => {
    expect(yearOf('2024-25')).toBe(2025);
    expect(yearOf('30 June 2025')).toBe(2025);
    expect(yearOf('31.12.2024')).toBe(2024);
    expect(yearOf('FY24')).toBe(2024);
  });
  test('row with note column, dash and brackets', () => {
    const r = parseRow({ cells: ['Cost of sales  19  (8,860,000)  (7,890,000)'] }, 0);
    expect(r.label).toBe('Cost of sales');
    expect(r.values).toEqual([-8860000, -7890000]);
    const d = parseRow({ cells: ['Lease liabilities - non-current portion', '240', '230'] }, 0);
    expect(d.label).toBe('Lease liabilities - non-current portion');
    expect(d.values).toEqual([240, 230]);
    const n = parseRow({ cells: ['Revenue grew to Tk 12,480 million from Tk 10,950 million last year'] }, 0);
    expect(n.values).toEqual([]);
  });
});

describe('corporate annual report: every format gives the same answer', () => {
  const files = [
    'rupali_annual_report.pdf', 'rupali_secured_aes256.pdf', 'rupali_secured_rc4.pdf', 'rupali_objstm.pdf',
    'rupali_libreoffice.pdf', 'rupali_statements.docx', 'rupali_statements.doc',
  ];
  test.each(files)('%s', async (f) => {
    const o = await imp(f);
    const ds = o.result.dataset;
    expect(ds.entity).toBe('corporate');
    expect(ds.unit).toBe('1');
    expectFields(ds.current.v, expected.corporate, f);
    expectFields(ds.prior.v, expected.corporatePrior, f + ' (prior)');
  });
  test('directors report, five-year summary and the separate statements are ignored', async () => {
    const o = await imp('rupali_annual_report.pdf');
    expect(o.result.meta.skippedDuplicates.sort()).toEqual(['BS', 'IS']);
    expect(o.result.meta.company).toBe('Rupali Cement PLC');
    expect(o.result.dataset.current.label).toContain('2025');
  });
  test('password-protected PDF asks for the password and then opens', async () => {
    await expect(imp('rupali_password.pdf')).rejects.toBeInstanceOf(PdfPasswordError);
    await expect(imp('rupali_password.pdf', { password: 'wrong' })).rejects.toBeInstanceOf(PdfPasswordError);
    const o = await imp('rupali_password.pdf', { password: 'open-me' });
    expectFields(o.result.dataset.current.v, expected.corporate, 'password pdf');
  });
});

describe('banks', () => {
  test.each(['padma_bank.xlsx', 'padma_bank.xls'])('%s (oldest year first, Bangladesh Bank format)', async (f) => {
    const o = await imp(f);
    expect(o.result.dataset.entity).toBe('bank');
    expect(o.result.meta.reversedColumns).toBe(true);
    expectFields(o.result.dataset.current.v, expected.bank, f);
  });
  test('Islamic bank (HTML, investments = financing, profit paid on deposits)', async () => {
    const o = await imp('islami_bank.html');
    const v = o.result.dataset.current.v;
    expect(o.result.dataset.entity).toBe('bank');
    expect(o.result.dataset.islamic).toBe(true);
    expect(o.result.dataset.unit).toBe('crore');
    expectFields(v, { loans: 18500, investments: 2100, interestIncome: 1950, interestExpense: 1320, nonInterestIncome: 280, deposits: 19400, opex: 470, loanLossProvision: 110, tax: 140, netProfitReported: 190, cash: 1350, shortTermDebt: 900, longTermDebt: 500, equity: 1500, totalAssetsR: 23000 }, 'islamic');
  });
});

describe('microfinance', () => {
  test.each(['jamuna_mfi.csv', 'jamuna_mfi.ods'])('%s', async (f) => {
    const o = await imp(f);
    expect(o.result.dataset.entity).toBe('mfi');
    expectFields(o.result.dataset.current.v, expected.mfi, f);
  });
});

describe('structured & legacy formats', () => {
  test('inline XBRL: scale, sign, segment contexts', async () => {
    const o = await imp('meghna_ixbrl.xhtml');
    const v = o.result.dataset.current.v;
    expectFields(v, { revenue: 5420.5e6, cogs: 3600e6, opex: 930e6, interestExpense: 95e6, tax: 180e6, netProfitReported: 615.5e6, cash: 300e6, receivables: 640e6, inventory: 880e6, otherCurrentAssets: 180e6, totalAssetsR: 6500e6, equity: 3900e6, ocf: 700e6 }, 'ixbrl');
    expectFields(o.result.dataset.prior.v, { revenue: 4980e6, cogs: 3350e6 }, 'ixbrl prior');
    expect(o.result.dataset.current.label).toBe('2025');
  });
  test('Tally XML export (single period, signed balances)', async () => {
    const o = await imp('tally_balance_sheet.xml');
    expectFields(o.result.dataset.current.v, { payables: 4200000, inventory: 6500000, receivables: 5900000, cash: 1800000 }, 'tally');
  });
  test('RTF report', async () => {
    const o = await imp('sonar_report.rtf');
    expectFields(o.result.dataset.current.v, { inventory: 3400000, receivables: 2250000, cash: 600000, equity: 9000000 }, 'rtf');
    expectFields(o.result.dataset.prior.v, { inventory: 3100000 }, 'rtf prior');
  });
  test('pasted text with Bengali digits, lakh grouping, notes and dashes', () => {
    const t = readFileSync(join(FX, 'khan_pasted_bengali.txt'), 'utf8');
    const o = importPastedText(t);
    expectFields(o.result.dataset.current.v, { revenue: 564000000, cogs: 412000000, opex: 70000000, interestExpense: 15000000, otherIncome: 0, tax: 12000000, netProfitReported: 55000000 }, 'pasted');
    expectFields(o.result.dataset.prior.v, { revenue: 482000000, otherIncome: 1500000 }, 'pasted prior');
    expect(o.result.dataset.current.label).toBe('2024-25');
  });
  test('switching entity type re-maps the same rows', async () => {
    const o = await imp('padma_bank.xlsx');
    const asCorp = remap(o, 'corporate');
    expect(asCorp.result.dataset.entity).toBe('corporate');
    expect(asCorp.result.dataset.current.v.loans).toBeUndefined();
  });
});
