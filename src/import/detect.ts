import { EntityType, UnitKey } from '../engine/fields';
import { ParsedRow } from './rows';
import { Section, Sub } from './rules';

const PFX = '(?:(?:consolidated|separate|standalone|condensed|interim|unaudited|audited|un audited|group|company|bank|and)\\s+)*';
const SECTION_PATTERNS: [Section, RegExp][] = [
  ['BS', new RegExp(`\\b${PFX}(statements? of financial position|balance sheets?|statements? of (assets and liabilities|financial condition|affairs))\\b`)],
  ['IS', new RegExp(`\\b${PFX}(statements? of (profit or loss|comprehensive income|income|profit and loss|operations)|income statements?|profit and loss (account|statement)|statements? of profit or loss and other comprehensive income|income and expenditure (account|statement)|statements? of income and expenditure|revenue account)\\b`)],
  ['CF', new RegExp(`\\b${PFX}(statements? of cash ?flows?|cash ?flow statements?|statements? of receipts and payments)\\b`)],
  ['EQ', new RegExp(`\\b${PFX}(statements? of changes in (equity|shareholders equity|capital fund|net assets|fund)|changes in equity)\\b`)],
  ['NOTES', /^notes to (the )?(consolidated |separate )?(financial statements|accounts)|^significant accounting policies|^notes forming part/],
  ['OTHER', /^(five|ten|5|10) years? (financial )?(summary|highlights|progress|performance)|^financial highlights|^value added statements?|^key (operating and )?financial (data|highlights|indicators)|^(market|economic) value added|^directors? report|^report of the (board|directors)|^(independent )?auditors? report|^management discussion|^ratio analysis|^graphical presentation|^shareholding (structure|position)/],
];
const SHEET_ALIASES: [Section, RegExp][] = [
  ['BS', /^(bs|b s|balance|sofp|fp|position|financial position|assets and liabilities)$/],
  ['IS', /^(pl|p l|p and l|pnl|income|is|soci|sopl|profit|profit and loss|ie|i and e|income and expenditure|revenue)$/],
  ['CF', /^(cf|cash|cash flow|cfs|cashflow)$/],
  ['EQ', /^(soce|equity|changes in equity)$/],
];

const BAD_HEADING = /^(the|this|these|in|we|our|of|see|refer|as|for|which|page|accompanying)\b|in accordance|presented|prepared|includes|comprise|refer|integral part|should be read|annexed|signed/;

export function sectionOf(norm: string, isSheet = false): Section | null {
  if (!norm || norm.length > 110) return null;
  if (isSheet) for (const [s, re] of SHEET_ALIASES) if (re.test(norm)) return s;
  if (BAD_HEADING.test(norm)) return null;
  for (const [s, re] of SECTION_PATTERNS) if (re.test(norm)) return s;
  return null;
}

export function subOf(norm: string): Sub | 'end' | undefined {
  if (/^(assets )?non current assets$|^fixed assets$|^property and assets$/.test(norm)) return 'NCA';
  if (/^(assets )?current assets$/.test(norm)) return 'CA';
  if (/^non current liabilities$|^long term liabilities$/.test(norm)) return 'NCL';
  if (/^current liabilities( and provisions)?$/.test(norm)) return 'CL';
  if (/^(shareholders |owners |stockholders |members )?equity( and reserves)?$|^capital and reserves$|^capital fund$/.test(norm)) return 'EQ';
  if (/^total (non current |current )?(assets|liabilities)$/.test(norm)) return 'end';
  return undefined;
}

export function detectEntity(text: string): { entity: EntityType; islamic: boolean; scores: Record<EntityType, number> } {
  const t = text.toLowerCase().replace(/[’']/g, '');
  const count = (re: RegExp) => (t.match(re) || []).length;
  const w = (re: RegExp, weight: number) => Math.min(count(re), 4) * weight;
  const bank =
    w(/deposits and other accounts/g, 3) + w(/balance with bangladesh bank/g, 4) + w(/net interest income/g, 3) + w(/money at call/g, 3) +
    w(/statutory liquidity|\bslr\b|\bcrr\b/g, 2) + w(/bills purchased and discounted/g, 3) + w(/capital to risk|\bcrar\b/g, 3) +
    w(/commission,? exchange and brokerage/g, 3) + w(/mudaraba/g, 2) + w(/profit paid on deposits/g, 3) + w(/loans and advances/g, 1) +
    w(/non.?banking assets/g, 3) + w(/bangladesh bank/g, 1);
  const mfi =
    w(/service charge/g, 2) + w(/members.? savings/g, 4) + w(/loans? to members/g, 4) + w(/\bpksf\b/g, 3) + w(/micro.?credit/g, 3) +
    w(/micro.?finance/g, 2) + w(/cumulative surplus/g, 3) + w(/excess of income over expenditure/g, 2) + w(/\bmra\b/g, 2) +
    w(/capital fund/g, 2) + w(/loan loss provision/g, 1) + w(/portfolio at risk/g, 2);
  const corporate =
    w(/cost of (sales|goods sold|revenue)/g, 3) + w(/inventories/g, 2) + w(/gross profit/g, 3) + w(/trade (and other )?receivables/g, 2) +
    w(/trade (and other )?payables/g, 2) + w(/\bturnover\b/g, 1) + w(/workers.? profit participation/g, 1);
  const scores = { corporate, bank, mfi };
  let entity: EntityType = 'corporate';
  if (bank >= 6 && bank > corporate && bank >= mfi) entity = 'bank';
  else if (mfi >= 6 && mfi > corporate && mfi > bank) entity = 'mfi';
  const islamic = entity === 'bank' && /mudaraba|shari.?ah|islami|bai.?murabaha|bai.?muajjal|profit paid on deposits|ijarah/.test(t);
  return { entity, islamic, scores };
}

export function detectUnit(text: string): { unit: UnitKey; evidence?: string } {
  // Only unit *declarations* count ("Taka in million", "(Amount in '000)", "BDT crore"), never narrative amounts ("Tk 12,480 million").
  const t = text.toLowerCase().replace(/[’‘`]/g, "'");
  const re = /(?:^|[^\d,.]\s?)(?:\b(?:in|taka|tk\.?|bdt|amounts?|figures?|usd|currency)\s*(?:in\s*)?)[('"]?\s*(crores?|lakhs?|lacs?|millions?|mn|billions?|bn|'000|000|thousands?)\b/g;
  const tally: Record<string, number> = {};
  let evidence: string | undefined;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const w = m[1];
    const u: UnitKey = /^cror/.test(w) ? 'crore' : /^(lakh|lac)/.test(w) ? 'lakh' : /^(million|mn)/.test(w) ? 'million' : /^(billion|bn)/.test(w) ? 'billion' : 'thousand';
    tally[u] = (tally[u] || 0) + 1;
    if (!evidence) evidence = m[0].trim();
  }
  const best = (Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0] as UnitKey | undefined) ?? '1';
  return { unit: best, evidence: best === '1' ? undefined : evidence };
}

export function detectCurrency(text: string): string {
  const t = text.slice(0, 200000);
  const n = (re: RegExp) => (t.match(re) || []).length;
  const bdt = n(/\b(BDT|Taka|Tk\.?)\b|৳/gi);
  const usd = n(/\b(USD|US\$)\b/g);
  const inr = n(/\b(INR|Rs\.?)\b/g);
  if (usd > bdt && usd > inr) return 'USD';
  if (inr > bdt && inr > usd) return 'INR';
  return 'BDT';
}

export function detectPeriodMonths(text: string): number {
  const t = text.toLowerCase();
  const n = (re: RegExp) => (t.match(re) || []).length;
  const year = n(/year ended|for the year|annual report/g);
  const q = [
    [3, n(/three months|3 months|first quarter|quarter ended|q1\b|jul(y)?\s?-\s?sep|jan(uary)?\s?-\s?mar/g)],
    [6, n(/six months|6 months|half.?year|jul(y)?\s?-\s?dec|jan(uary)?\s?-\s?jun/g)],
    [9, n(/nine months|9 months|third quarter|jul(y)?\s?-\s?mar(ch)?\b/g)],
  ] as const;
  let best = 12, bestN = year;
  for (const [m, c] of q) if (c > bestN) { best = m; bestN = c; }
  return best;
}

export function detectCompany(rows: ParsedRow[]): string | undefined {
  for (const r of rows.slice(0, 400)) {
    const l = r.label || r.raw;
    if (!l || l.length > 80 || l.length < 5 || r.values.length || r.years) continue;
    const n = r.norm;
    if (/statement|notes|auditor|report|policies|page|annual|directors|chairman|contents|year|period|ended|as at|taka|amount/.test(n)) continue;
    if (/\b(limited|ltd|plc|bank|finance|foundation|society|sangstha|samity|corporation|company|industries|group|inc|llc|pharmaceuticals|textiles|mills|enterprise|trust)\b/.test(n)) {
      return l.replace(/\s+and its subsidiar(y|ies).*$/i, '').replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }
  return undefined;
}
