import { EntityType, FieldKey } from '../engine/fields';

export type Section = 'BS' | 'IS' | 'CF' | 'EQ' | 'NOTES' | 'OTHER';
export type Sub = 'NCA' | 'CA' | 'NCL' | 'CL' | 'EQ' | null;
export type TempKey = 'tmpNII' | 'tmpTOI' | 'tmpTotalIncome' | 'tmpTotalExpenditure' | 'tmpNCL' | 'equityPart' | 'tmpBankLiquid' | 'tmpCashSub' | 'tmpTier1' | 'tmpTier2' | 'skip';
export type Target = FieldKey | TempKey;
export type Sign = 'abs' | 'natural' | 'expense';

export interface Ctx {
  entity: EntityType;
  islamic: boolean;
  section: Section | null;
  sub: Sub;
}

export interface Rule {
  id: string;
  f: Target | ((c: Ctx) => Target | null);
  re: RegExp;
  ex?: RegExp;
  mode: 'total' | 'part';
  pr?: number | ((norm: string) => number);
  sec?: Section[];
  sub?: Sub[];
  ent?: EntityType[];
  sign?: Sign;
  when?: (c: Ctx) => boolean;
  /** keep evaluating further rules after this one applied */
  cont?: boolean;
  /** found in the notes: allowed there at full priority, parts included */
  notes?: boolean;
  /** read the row's percentage values (e.g. "13.25%") instead of amounts */
  usePct?: boolean;
}

const CO: EntityType[] = ['corporate'];
const FI: EntityType[] = ['bank', 'mfi'];
const BK: EntityType[] = ['bank'];
const MF: EntityType[] = ['mfi'];
const IS: Section[] = ['IS'];
const BS: Section[] = ['BS'];
const CF: Section[] = ['CF'];

/** Lines that must never be mapped (subtotals, per-share data, combined totals). */
export const SKIP_PREFIX = /^(increase|decrease|changes? in|movement in|adjustments?|add|less|net (increase|decrease)|effect of|opening|closing balance|balance (as at|at)|as at|for the year ended|particulars|notes?$)/;

export const RULES: Rule[] = [
  // ---- combined totals & things to ignore -------------------------------------------------------
  { id: 'skip-tle', f: 'skip', mode: 'total', re: /^total (equity|liabilities|shareholders equity|capital|capital fund|fund|funds|net worth) and (liabilities|equity|shareholders|capital)|^total liabilities and|^total equity and|^equity and liabilities$|^liabilities and (shareholders |owners )?(equity|capital)$|^total capital and liabilities|^total liabilities (and )?(capital|fund)/ },
  { id: 'shares', f: 'sharesOutstanding', mode: 'total', sign: 'abs', ent: ['corporate', 'bank'], re: /^(weighted average )?(number|no) of (ordinary |issued |outstanding )?shares( outstanding)?|^shares outstanding|^ordinary shares outstanding/, ex: /per|face|value|price/ },
  { id: 'skip-sub', f: 'skip', mode: 'total', re: /^(gross (profit|loss|margin)|operating (profit|loss)( before| after)?|profit (loss )?from operations|(net )?profit (loss )?before|loss before|ebitda?|earnings before|total comprehensive|other comprehensive|basic|diluted|earnings per share|eps|nav( per share)?|net asset value per share|net operating cash flow per share|nocfps|profit available for|dividend per share|face value|market price)/ },

  // ---- net profit -------------------------------------------------------------------------------
  {
    id: 'np', f: 'netProfitReported', mode: 'total', sign: 'natural', sec: IS,
    re: /^(net )?(profit|loss|income|surplus|deficit)( loss| profit| deficit)? (for|after) (the )?(year|period|tax|taxation|income tax)|^net (profit|income|surplus|loss)( loss)?( after (tax|taxation|income tax))?$|^profit after (tax|taxation)|^net profit after|^excess of income over expenditure|^surplus (deficit )?for the (year|period)|^net surplus|^profit (loss )?attributable to (owners|equity holders|shareholders|ordinary)|^profit for the (year|period)/,
    ex: /before|comprehensive|per share|retained|transferred|appropriation|minority|non controlling|growth|margin/,
    pr: (n) => (/attributable/.test(n) ? 8 : 10),
  },

  // ---- corporate income statement ---------------------------------------------------------------
  {
    id: 'rev', f: 'revenue', mode: 'total', sign: 'abs', ent: CO, sec: IS,
    re: /^(net |gross |total )?(revenue|revenues|turnover|sales)\b|^revenue from contracts|^income from (sales|operations)$/,
    ex: /reserve|deferred|receiv|cost of|tax|expens|growth|return|ratio|per share|commission|promotion|centre|center|office|team|proceeds|vat|discount|to total|unearned|advance|of (fixed|property|investments?|shares|assets)/,
    pr: (n) => (/^gross/.test(n) ? 4 : /^total/.test(n) ? 9 : 10),
  },
  { id: 'cogs', f: 'cogs', mode: 'total', sign: 'abs', ent: CO, sec: IS, re: /^(total )?cost of (goods sold|sales|revenue|services|goods|production|products sold|materials consumed)|^cogs\b|^direct costs?$/ },
  { id: 'opex-total', f: 'opex', mode: 'total', sign: 'abs', sec: IS, re: /^total (operating|administrative selling and distribution|administrative and selling|overhead|administrative and general) (expenses|costs)|^operating expenses( total)?$|^total operating costs?$|^total opex$/, pr: 10 },
  { id: 'mfi-dep', f: 'opex', mode: 'part', sign: 'abs', ent: FI, sec: IS, re: /^depreciation/, ex: /accumulated|less|rate/, cont: true },
  { id: 'da', f: 'da', mode: 'part', sign: 'abs', sec: ['IS', 'CF'], re: /^depreciation( and amorti[sz]ation| and repairs?| on| of property plant and equipment| of fixed assets| expenses?| charged)?|^amorti[sz]ation( expenses?| of (intangible|right of use))?|^depreciation of right of use/, ex: /accumulated|less|written|rate|policy|method|deferred|reserve/ },
  {
    id: 'opex-part', f: 'opex', mode: 'part', sign: 'abs', ent: CO, sec: IS,
    re: /^(general and )?administrative( and general)?( and selling)?( and distribution)? (expenses|costs|overheads)|^admin(istration)? expenses|^selling( and)? (and )?(distribution|marketing)|^selling expenses|^distribution (expenses|costs)|^marketing( and selling)? expenses|^research and development|^other operating expenses|^selling general and administrative|^sg and a\b|^sga\b|^administrative selling and distribution|^general and administrative|^management expenses/,
  },
  {
    id: 'fin-cost', f: 'interestExpense', mode: 'total', sign: 'abs', ent: CO, sec: IS,
    re: /^(net )?finance (costs?|expenses?|charges?)|^financial (expenses?|charges?|costs?)|^interest (expenses?|charges?)|^interest (on|charges on) (loans?|borrowings?|bank|overdraft|lease|term)|^borrowing costs?|^bank (interest|charges and interest)|^finance and interest|^interest and finance/,
    ex: /income|capitali[sz]ed|paid|receiv/,
  },
  { id: 'oth-exp', f: 'otherExpenses', mode: 'part', sign: 'expense', ent: CO, sec: IS, re: /^(contribution to |provision for |allocation (for|to) )?(workers )?(profit participation|wppf)|^(other|non operating) (expenses|losses|charges)|^loss on|^share of loss|^impairment (loss|of)|^foreign exchange loss|^exchange loss|^bad debts? written off/ },
  { id: 'oth-inc', f: 'otherIncome', mode: 'part', sign: 'natural', ent: CO, sec: IS, re: /^other (operating )?(income|gains?)|^non operating income|^finance income|^interest income|^investment income|^dividend income|^income from (investments?|fdr|bank|associates?)|^gain on|^share of (profit|results?) (of|from)|^foreign exchange gain|^exchange gain|^net finance income|^miscellaneous income/, ex: /comprehensive|expense/ },

  // ---- tax (all) -------------------------------------------------------------------------------
  {
    id: 'tax-total', f: 'tax', mode: 'total', sign: 'expense', sec: IS,
    re: /^(total )?(income )?tax(ation)? (expenses?|charge)( income)?$|^income tax( expenses?)?( income)?$|^provision for (income )?tax(ation)?|^tax (expenses?|charge)|^taxation$|^income tax expense|^(less )?tax$|^corporate (income )?tax/,
    ex: /before|after|net of|payable|paid|deferred tax (assets?|liabilit)|current tax (assets?|liabilit)|advance|recoverable|holiday|rate/,
  },
  { id: 'tax-part', f: 'tax', mode: 'part', sign: 'expense', sec: IS, re: /^current tax( expenses?| charge| provision)?( for the year)?$|^deferred tax( expenses?| income| expenses? income| charge)?$|^prior years? tax|^tax for (earlier|prior) years|^short provision|^(current|deferred) (income )?tax (expense|income)/ },

  // ---- bank / MFI income statement -------------------------------------------------------------
  { id: 'isl-inv-inc', f: 'interestIncome', mode: 'total', sign: 'abs', ent: BK, sec: IS, when: (c) => c.islamic, re: /^(total )?investment income$|^profit on investments?$|^income from investments?$/ },
  { id: 'bank-ii', f: 'interestIncome', mode: 'total', sign: 'abs', ent: BK, sec: IS, re: /^(total )?interest (income|earned)|^interest and similar income|^interest on loans and advances|^profit (on|from) (general )?(investments?|financing)|^income from (investments?|financing) (operations|activities)|^investment income from/, ex: /net|paid|expense/ },
  { id: 'mfi-ii', f: 'interestIncome', mode: 'total', sign: 'abs', ent: MF, sec: IS, ex: /savings|deposit|pksf|borrow|paid|bank/, re: /^service charges?( income| on loans?| received| earned| realised)?$|^(interest|service charge) (income )?(on|from) (loans?|microcredit|micro credit|members? loans?|credit)|^income from (loans?|microcredit|micro credit|credit|micro finance)|^interest on loans? to members|^service charge on (microcredit|micro credit|loans?)/ },
  { id: 'fi-ie-total', f: 'interestExpense', mode: 'total', sign: 'abs', ent: FI, sec: IS, re: /^total (interest|financial) (expenses?|costs?)|^interest paid on deposits( and)? borrowings|^interest (expenses?|paid)$|^profit paid (on|to) (deposits|depositors|mudaraba)|^interest paid on deposits/ },
  { id: 'fi-ie-part', f: 'interestExpense', mode: 'part', sign: 'abs', ent: FI, sec: IS, re: /^interest (on|paid on) (members )?savings|^interest on (loans?|borrowings?)|^service charges? (on|paid on|to) (pksf|loans?|borrowings)|^interest paid|^financial (expenses?|costs?)|^finance costs?|^interest on (deposits|term deposits|fdr deposits)|^interest expenses? on/ },
  { id: 'bank-nii', f: 'tmpNII', mode: 'total', sign: 'natural', ent: BK, sec: IS, re: /^net (interest|investment|profit) income|^net interest (and investment )?income/ },
  { id: 'bank-toi', f: 'tmpTOI', mode: 'total', sign: 'natural', ent: BK, sec: IS, re: /^total operating income|^operating income$|^total income$/ },
  { id: 'mfi-ti', f: 'tmpTotalIncome', mode: 'total', sign: 'natural', ent: MF, sec: IS, re: /^total (income|revenue|operating income)$|^total income for the year/ },
  { id: 'bank-nonii', f: 'nonInterestIncome', mode: 'part', sign: 'natural', ent: BK, sec: IS, re: /^investment income|^income from investments? in shares|^commission( exchange and brokerage)?|^exchange (earnings|gain|income)|^brokerage|^fees? and commission|^other operating income|^non interest income|^dividend income|^gain on sale of (securities|shares)|^fees? income|^other income/ },
  { id: 'mfi-nonii', f: 'nonInterestIncome', mode: 'part', sign: 'natural', ent: MF, sec: IS, re: /^(bank )?interest (on|from) (fdr|bank|fixed deposits?|savings accounts?|bank deposits?|investments?)|^bank interest|^other (operating )?income|^membership|^admission fees?|^pass ?book|^sale of (forms|pass book)|^grants? income|^donations?( income)?|^income from (fdr|investments?)|^miscellaneous income|^fees? income|^insurance (premium|income)/ },
  { id: 'fi-total-exp', f: 'tmpTotalExpenditure', mode: 'total', sign: 'abs', ent: MF, sec: IS, re: /^total (expenditure|expenses|costs?)$/ },
  {
    id: 'fi-opex-part', f: 'opex', mode: 'part', sign: 'abs', ent: FI, sec: IS,
    re: /^salar(y|ies)( and (allowances?|benefits))?|^staff (costs?|salar|welfare|benefits)|^employee benefits?|^office rent|^rent|^travel(ling)?( and conveyance)?|^conveyance|^printing and stationery|^stationery|^utilities|^electricity|^telephone|^communication|^postage|^training|^audit(ors)? fees?|^repairs?( and maintenance)?|^maintenance|^fuel|^vehicle|^entertainment|^meeting|^insurance|^bank charges|^legal|^professional fees|^advertisement|^miscellaneous expenses|^other (administrative |operating )?expenses|^general expenses|^managing directors? (salary|remuneration)|^directors? fees|^chief executive|^shariah|^computer/,
    ex: /income|recover/,
  },
  { id: 'llp-total', f: 'loanLossProvision', mode: 'total', sign: 'expense', ent: FI, sec: IS, re: /^total provisions?$|^total provision for (loans|investments|loan loss)/ },
  { id: 'llp-part', f: 'loanLossProvision', mode: 'part', sign: 'expense', ent: FI, sec: IS, re: /^provisions? (for|against) (loans?( and advances)?|investments|classified|unclassified|bad and doubtful|loan loss(es)?|credit loss(es)?|impairment|diminution|off balance|other assets)|^loan loss provisions?( expenses?)?|^provision for loan loss(es)?|^impairment (losses? )?(on|charge)|^expected credit loss|^other provisions?$|^provision expenses?$/, ex: /tax|wppf|gratuity|bonus/ },

  // ---- balance sheet totals ---------------------------------------------------------------------
  { id: 'ta', f: 'totalAssetsR', mode: 'total', sign: 'abs', sec: BS, re: /^total (assets|property and assets|properties and assets)( employed)?$|^total assets$/ },
  { id: 'nca-total', f: 'nonCurrentAssets', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^total non current assets$|^non current assets( total)?$|^total fixed assets$/, pr: (n) => (/^total/.test(n) ? 10 : 9) },
  { id: 'tca', f: 'totalCurrentAssetsR', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^total current assets$|^current assets( total)?$/ },
  { id: 'tcl', f: 'totalCurrentLiabilitiesR', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^total current liabilities$|^current liabilities( total)?$|^current liabilities and provisions$/ },
  { id: 'ncl', f: 'tmpNCL', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^total non current liabilities$|^non current liabilities( total)?$|^total long term liabilities$/ },
  { id: 'tl', f: 'totalLiabilitiesR', mode: 'total', sign: 'abs', sec: BS, re: /^total liabilities$/ },
  {
    id: 'equity', f: 'equity', mode: 'total', sign: 'natural', sec: BS,
    re: /^total (shareholders |stockholders |owners |members )?equity( attributable to (the )?(owners|equity holders|shareholders) of (the )?(company|parent|bank))?$|^(shareholders|stockholders|owners) equity( total)?$|^equity attributable to (the )?(owners|equity holders|shareholders)|^total (capital )?funds?$|^net assets$|^total shareholders funds?|^shareholders funds?$|^total equity$|^total capital and reserves?$|^capital and reserves?( total)?$/,
    ex: /liabilit|per share|ratio/,
    pr: (n) => (/^total equity$|^total shareholders equity$/.test(n) ? 10 : /attributable/.test(n) ? 9 : /fund/.test(n) ? 8 : 6),
  },
  { id: 're', f: 'retainedEarnings', mode: 'total', sign: 'natural', sec: BS, re: /^retained (earnings|profits?|surplus)|^accumulated (profits?|losses?|surplus|deficit)|^profit and loss (account|appropriation)|^unappropriated profit|^cumulative surplus|^surplus (in|on) (profit and loss|income)|^revenue reserves?$/ },
  { id: 'eq-part', f: 'equityPart', mode: 'part', sign: 'natural', sec: BS, re: /^(paid up |issued |ordinary |issued subscribed and paid up )?share capital|^paid up capital|^share premium|^(revaluation|general|capital|statutory|fair value|other|tax holiday|hedging|translation|asset revaluation|investment revaluation|dividend equalisation|merger) reserves?|^reserves?( and surplus)?$|^capital fund|^general fund|^reserve fund|^donor fund|^non controlling interests?|^minority interests?|^proposed dividend|^stock dividend|^capital reserves?/, ex: /per|face value|authori[sz]ed|movement/ },

  // ---- bank / MFI assets & funding ---------------------------------------------------------------
  { id: 'bank-liq', f: 'tmpBankLiquid', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^balance with other banks|^balances? with banks and financial|^money at call|^placement with (banks|other banks|financial)|^call money lending/ },
  { id: 'bank-cashsub', f: 'tmpCashSub', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^(cash )?in hand( including foreign currencies)?$|^balance with bangladesh bank|^balance with central bank|^balance with sonali bank/ },
  { id: 'isl-loans', f: 'loans', mode: 'total', sign: 'abs', ent: BK, sec: BS, when: (c) => c.islamic, re: /^(general )?investments?( etc)?$|^total investments?$|^investments? general|^investments? \(general\)/ },
  { id: 'isl-inv', f: 'investments', mode: 'total', sign: 'abs', ent: BK, sec: BS, when: (c) => c.islamic, re: /^investments? in shares and securities|^investments? in (islamic|government|sukuk|bangladesh government)/ },
  { id: 'bank-loans', f: 'loans', mode: 'total', sign: 'abs', ent: BK, sec: BS, re: /^(total )?loans? and advances( investments)?$|^loans and advances to customers|^total loans and advances|^financing$|^advances$|^total advances$/ },
  { id: 'bank-loans-part', f: 'loans', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^loans cash credits overdrafts|^bills purchased and discounted/ },
  { id: 'bank-inv', f: 'investments', mode: 'total', sign: 'abs', ent: BK, sec: BS, re: /^investments?$|^(total )?investments? in (government|govt|treasury|shares|securities|bonds)|^total investments$/ },
  { id: 'bank-inv-part', f: 'investments', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^government( securities)?$|^treasury (bills|bonds)|^others?$/, when: () => false },
  { id: 'mfi-loans', f: 'loans', mode: 'total', sign: 'abs', ent: MF, sec: BS, re: /^loans? (to|disbursed to|outstanding with|receivable from|with) (members|beneficiaries|borrowers|groups|clients)|^(microcredit|micro credit|micro finance|microfinance) loans?|^loans? outstanding|^loan portfolio|^loans? and advances|^members? loans?|^outstanding loans?|^loans? to (microcredit|micro credit)|^credit programme|^loans? (outstanding )?(net|gross)/ },
  { id: 'mfi-inv', f: 'investments', mode: 'part', sign: 'abs', ent: MF, sec: BS, re: /^investments?( in fdr| in fixed deposits?| in securities| in shares)?$|^fixed deposits?( receipts?)?|^fdrs?$|^short term investments?|^investment in (fdr|fixed)/ },
  { id: 'fi-nca', f: 'nonCurrentAssets', mode: 'part', sign: 'abs', ent: FI, sec: BS, re: /^fixed assets( including| net|$)|^property plant and equipment|^other assets$|^non banking assets|^intangible assets|^right of use|^advances?( deposits and prepayments)?$|^receivables?|^prepayments?|^deferred tax assets?|^accounts? receivables?|^other receivables/ },
  { id: 'bank-dep', f: 'deposits', mode: 'total', sign: 'abs', ent: BK, sec: BS, re: /^(total )?deposits( and other accounts)?$|^deposits and other accounts|^customer deposits|^deposits from customers|^total deposits/ },
  { id: 'bank-dep-part', f: 'deposits', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^(current|savings|fixed|term|special notice|short notice|mudaraba [a-z]+)( bank)? deposits|^bills payable|^bearer certificates|^deposit products|^current accounts and other accounts/ },
  { id: 'mfi-dep', f: 'deposits', mode: 'part', sign: 'abs', ent: MF, sec: BS, re: /^(members |member |group |general |voluntary |compulsory |mandatory |term |special )?savings( deposits?| fund)?$|^members savings|^savings (deposits?|of members)|^deposits? (from|of) members|^total savings|^members deposits?/ },
  { id: 'bank-borrow', f: 'shortTermDebt', mode: 'total', sign: 'abs', ent: BK, sec: BS, re: /^borrowings? from (other )?banks|^borrowings from bangladesh bank|^borrowings?$|^refinance|^call money borrowing|^placements? from (banks|other banks|financial)/ },
  { id: 'bank-sub', f: 'longTermDebt', mode: 'part', sign: 'abs', ent: BK, sec: BS, re: /^subordinated (debt|bonds?)|^perpetual bonds?|^non convertible|^bonds?$|^mudaraba (subordinated|perpetual)/ },
  { id: 'mfi-borrow', f: 'longTermDebt', mode: 'part', sign: 'abs', ent: MF, sec: BS, re: /^loans? from (pksf|banks?|other|financial|donors?)|^pksf loans?|^borrowings?( from)?|^bank loans?|^term loans?|^loan from|^long term loans?/ },
  { id: 'fi-oth-liab', f: 'otherCurrentLiabilities', mode: 'part', sign: 'abs', ent: FI, sec: BS, re: /^other liabilities$|^accrued|^provision for (income )?tax|^tax payable|^current tax liabilit|^deferred tax liabilit|^staff (welfare|provident)|^gratuity( fund)?|^insurance fund|^disaster management|^dmf|^other payables?|^accounts? payables?|^loan loss provision fund|^risk fund/ },
  { id: 'llr-bs', f: 'loanLossReserve', mode: 'total', sign: 'abs', ent: FI, sec: BS, re: /^loan loss (provision|reserve)s?$|^provision for loan loss(es)?$|^provisions? (for|against) (loans?( and advances)?|classified loans|investments)$|^llp$|^lla$|^loan loss allowance/, cont: true },
  { id: 'npl-part', f: 'npl', mode: 'part', sign: 'abs', ent: BK, notes: true, re: /^(sub ?standard|ss)( loans| advances| investments)?$|^doubtful( loans| advances| investments)?$|^(bad|bad and loss|bad loss|loss)( loans| advances| investments)?$/ },
  { id: 'tier1', f: 'tmpTier1', mode: 'total', sign: 'abs', ent: BK, notes: true, re: /^(total )?(tier 1|tier i|tier one|core) capital|^total tier 1|^total going concern capital/, ex: /ratio|common equity tier 1 ratio|additional|%/ },
  { id: 'tier2', f: 'tmpTier2', mode: 'total', sign: 'abs', ent: BK, notes: true, re: /^(total )?(tier 2|tier ii|tier two|supplementary) capital|^total tier 2|^total gone concern capital/, ex: /ratio|%/ },
  { id: 'crar', f: 'crarReported', mode: 'total', sign: 'abs', ent: BK, notes: true, usePct: true, re: /^capital to risk(weighted| weighted) assets? ratio|^crar\b|^capital adequacy ratio|^total capital ratio|^car\b/ },
  { id: 'llr-notes', f: 'loanLossReserve', mode: 'part', sign: 'abs', ent: FI, notes: true, sec: ['NOTES', 'BS'], re: /^(specific|general) provisions?( maintained| held)?( against| for)?( classified| unclassified)?( loans| advances| investments)?$|^provision (maintained|held) (for|against)/ },
  { id: 'llr-notes-total', f: 'loanLossReserve', mode: 'total', sign: 'abs', ent: FI, notes: true, sec: ['NOTES', 'BS'], re: /^total provisions? (maintained|held)|^provision maintained$/, pr: 9 },
  { id: 'npl', f: 'npl', mode: 'total', sign: 'abs', ent: FI, notes: true, re: /^(total )?(classified|non performing|impaired|overdue|defaulted?) (loans?|advances|investments|portfolio)|^npls?$|^portfolio at risk|^par( 30| 90)?$|^loans? overdue|^overdue loans?|^gross npl|^total classified/ },
  { id: 'regcap', f: 'regulatoryCapital', mode: 'total', sign: 'abs', ent: BK, notes: true, re: /^total (regulatory|eligible) capital|^total capital( base)?$|^regulatory capital|^total eligible regulatory capital|^total capital \(tier 1 and tier 2\)/ },
  { id: 'rwa', f: 'rwa', mode: 'total', sign: 'abs', ent: BK, notes: true, re: /^total risk weighted assets|^risk weighted assets( rwa)?$|^total rwa/ },

  // ---- corporate balance sheet lines -------------------------------------------------------------
  { id: 'cash-part', f: 'cash', mode: 'part', sign: 'abs', ent: ['corporate', 'mfi'], sec: BS, re: /^cash in hand$|^cash at banks?$|^balances? (at|with) banks?$|^cash in transit|^cash at bank (current|savings|std)/ },
  {
    id: 'cash', f: 'cash', mode: 'total', sign: 'abs', sec: BS,
    re: /^cash and cash equivalents|^cash and bank( balances?)?$|^cash at bank and (in )?hand|^cash in hand and (at|with) banks?|^cash and short term deposits|^cash$|^cash in hand and at bank$|^cash and bank balances|^cash and balances/,
    ex: /beginning|opening|net increase|net decrease|effect|flow|restricted|per share/,
  },
  { id: 'cash-cf', f: 'cash', mode: 'total', sign: 'abs', sec: CF, re: /^cash and cash equivalents at (the )?(end|closing)|^closing cash/, pr: 3 },
  {
    id: 'rec', f: 'receivables', mode: 'total', sign: 'abs', ent: CO, sec: BS,
    re: /^(trade )?(and other )?receivables?( net)?$|^trade (and other )?receivables|^accounts receivables?( net)?|^trade debtors|^sundry debtors|^debtors$|^bills receivable|^receivables from customers|^trade and bills receivable/,
    ex: /^other receivables|non current|long term|related part/,
    pr: (n) => (/^trade receivables|^accounts receivable/.test(n) ? 10 : /trade and other/.test(n) ? 9 : 7),
  },
  { id: 'inv', f: 'inventory', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^inventor(y|ies)( net)?$|^(closing )?stocks?( in trade| in hand)?( and stores)?$|^stock in trade|^inventories and|^merchandise|^inventories$/ },
  {
    id: 'oca', f: 'otherCurrentAssets', mode: 'part', sign: 'abs', ent: CO, sec: BS, sub: ['CA', null],
    re: /^advances?( deposits and prepayments| and prepayments| and deposits)?$|^advances deposits|^deposits and prepayments|^prepayments?|^other (current )?(receivables|assets)|^advance income tax|^income tax (assets|recoverable)|^current tax assets?|^short term (investments?|deposits)|^investments? in (fdr|fixed deposits?|marketable|shares|listed)|^fixed deposits?( receipts?)?|^fdrs?$|^marketable securities|^stores( and spares)?|^spares and|^loans? (to|and advances to) (employees|related|subsidiar|others|sister)|^due from|^accrued (interest|income)|^interest receivable|^dividend receivable|^financial assets at fair value|^investments?$|^other receivables|^contract assets|^assets held for sale/,
  },
  { id: 'ppe', f: 'ppe', mode: 'total', sign: 'abs', ent: CO, sec: BS, sub: ['NCA', null], cont: true, re: /^property plant and equipment( net)?$|^fixed assets( net| at cost less accumulated depreciation)?$|^property plant and equipments?$/ },
  {
    id: 'nca', f: 'nonCurrentAssets', mode: 'part', sign: 'abs', ent: CO, sec: BS, sub: ['NCA', null],
    re: /^property plant and equipment|^fixed assets|^right of use|^capital work in progress|^cwip|^intangible|^goodwill|^investment propert|^long term (investments?|deposits|loans|receivables|advances)|^investments? in (subsidiar|associate|joint)|^deferred tax assets?|^investments?$|^other non current assets|^biological assets|^lease(hold)? (land|assets)|^land( and building)?$|^plant and machinery|^security deposits?$|^equity accounted|^available for sale/,
  },
  { id: 'pay', f: 'payables', mode: 'total', sign: 'abs', ent: CO, sec: BS, re: /^(trade )?(and other )?payables?$|^trade (and other )?payables|^accounts payables?|^trade creditors|^sundry creditors|^creditors( and accruals)?$|^bills payable|^creditors for (goods|supplies)/, ex: /non current|long term/ },
  { id: 'std', f: 'shortTermDebt', mode: 'part', sign: 'abs', ent: CO, sec: BS, re: /^short term (borrowings?|loans?|debts?|bank loans?|finance)|^bank overdrafts?|^overdrafts?|^cash credits?|^working capital loans?|^current (portion|maturity|maturities) of (long term |non current )?(loans?|borrowings?|debts?|lease|finance lease|term loans?|obligation)|^(loans? and )?borrowings? current( portion)?|^loans? from (directors?|related part|sister)|^time loans?|^ltr|^loans? against trust receipts?|^demand loans?|^revolving|^bank loans? current|^current borrowings/ },
  {
    id: 'borrow-generic', f: (c) => (c.sub === 'CL' ? 'shortTermDebt' : 'longTermDebt'), mode: 'part', sign: 'abs', ent: CO, sec: BS,
    re: /^(bank )?(borrowings?|loans?)( from banks?( and (other )?financial institutions?)?)?$|^loans and borrowings$|^interest bearing (loans|borrowings)|^lease liabilit(y|ies)|^finance lease (liabilit|obligation)|^obligations? under (finance )?leases?/,
  },
  { id: 'ltd', f: 'longTermDebt', mode: 'part', sign: 'abs', ent: CO, sec: BS, re: /^long term (borrowings?|loans?|debts?|bank loans?|liabilities|finance)|^term loans?( from)?|^debentures?|^bonds?( payable)?|^redeemable (preference|bonds)|^non current (borrowings?|loans?|portion of)|^syndicated|^loans? from (banks? and financial|financial institutions)|^sukuk|^zero coupon|^preference shares/, ex: /(?<!non )current (portion|maturity)/ },
  {
    id: 'ocl', f: 'otherCurrentLiabilities', mode: 'part', sign: 'abs', ent: CO, sec: BS, sub: ['CL', null],
    re: /^accrued (expenses?|liabilit)|^accruals|^liabilit(y|ies) for expenses|^provisions? (for expenses|and accruals)?$|^(income )?tax payable|^current tax liabilit|^provision for (income )?tax(ation)?|^income tax provision|^unclaimed dividends?|^unpaid dividends?|^dividend payable|^(provision for |payable to |liability for )?(workers )?(profit participation|wppf)|^other (current )?(payables|liabilit)|^due to|^advances? (from|received from) customers|^customer advances|^contract liabilit|^deposits? (from|received)|^security deposits? (received|payable)|^vat payable|^interest payable|^employee benefits? (payable|obligation)|^short term provisions?|^liabilities for (other )?finance|^other finance/,
  },
  { id: 'oncl', f: 'otherNonCurrentLiabilities', mode: 'part', sign: 'abs', ent: CO, sec: BS, sub: ['NCL', null], re: /^deferred tax liabilit|^deferred (income|revenue|government grant)|^gratuity|^employee benefit|^provisions?$|^retirement benefit|^defined benefit|^long term provisions?|^other non current liabilit|^security deposits? received|^deferred liabilit/ },

  // ---- cash flow --------------------------------------------------------------------------------
  { id: 'ocf', f: 'ocf', mode: 'total', sign: 'natural', sec: CF, re: /^net cash .*operat|^net operating cash flows?|^cash (generated|flows?) from operat(ing|ions)( activities)?( net)?$|^net cash (inflow|outflow) .*operat/, ex: /before|per share|tax paid|investing|financing/, pr: (n) => (/^net/.test(n) ? 10 : 5) },
  { id: 'capex', f: 'capex', mode: 'part', sign: 'abs', sec: CF, re: /^(acquisitions?|purchases?|additions?) (of|to) (property|fixed assets|ppe|plant|capital work|intangible|tangible|operating assets|right of use|non current assets|machinery)|^capital expenditures?|^capex|^investment in (fixed assets|property plant)|^payments? for (property|fixed assets|ppe|intangible|capital work)|^expenditure on capital work/ },
];
