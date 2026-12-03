import { Dataset } from './fields';

// Fictional illustrative datasets: not real companies.
export const SAMPLES: Dataset[] = [
  {
    company: 'Meghna Pharma Ltd. (sample)',
    industry: 'Pharmaceuticals',
    entity: 'corporate',
    currency: 'BDT',
    unit: 'million',
    periodMonths: 12,
    current: {
      label: 'FY 2024-25',
      v: {
        revenue: 46805, cogs: 25902, opex: 11204, da: 2650, otherIncome: 420, otherExpenses: 455, interestExpense: 1485, tax: 1983,
        cash: 5400, receivables: 6100, inventory: 9800, otherCurrentAssets: 2150, nonCurrentAssets: 41200,
        payables: 4200, shortTermDebt: 6900, otherCurrentLiabilities: 2300, longTermDebt: 8400, otherNonCurrentLiabilities: 1000,
        equity: 41850, retainedEarnings: 22600, ocf: 8350, capex: 3900, sharesOutstanding: 450_000_000, sharePrice: 410,
      },
    },
    prior: {
      label: 'FY 2023-24',
      v: {
        revenue: 42100, cogs: 23750, opex: 10400, da: 2400, otherIncome: 310, otherExpenses: 395, interestExpense: 1620, tax: 1520,
        cash: 4250, receivables: 5900, inventory: 9350, otherCurrentAssets: 1900, nonCurrentAssets: 38900,
        payables: 3950, shortTermDebt: 7400, otherCurrentLiabilities: 2150, longTermDebt: 9100, otherNonCurrentLiabilities: 900,
        equity: 36800, retainedEarnings: 18200, ocf: 6900, capex: 4100, sharesOutstanding: 450_000_000,
      },
    },
  },
  {
    company: 'Padma Commercial Bank PLC (sample)',
    industry: 'Commercial banking',
    entity: 'bank',
    currency: 'BDT',
    unit: 'crore',
    periodMonths: 12,
    current: {
      label: '2025',
      v: {
        interestIncome: 3450, interestExpense: 2310, nonInterestIncome: 980, opex: 1020, loanLossProvision: 390, tax: 330,
        cash: 2650, investments: 7800, loans: 29400, nonCurrentAssets: 1650, deposits: 33100, shortTermDebt: 2100, longTermDebt: 900,
        otherCurrentLiabilities: 2350, equity: 3050, retainedEarnings: 980, npl: 2470, loanLossReserve: 1610, regulatoryCapital: 3900, rwa: 29800,
        ocf: 1150, capex: 120, sharesOutstanding: 1_150_000_000, sharePrice: 14.2,
      },
    },
    prior: {
      label: '2024',
      v: {
        interestIncome: 2980, interestExpense: 2050, nonInterestIncome: 890, opex: 940, loanLossProvision: 310, tax: 290,
        cash: 2400, investments: 7100, loans: 27200, nonCurrentAssets: 1600, deposits: 30500, shortTermDebt: 2300, longTermDebt: 900,
        otherCurrentLiabilities: 1900, equity: 2700, retainedEarnings: 820, npl: 2040, loanLossReserve: 1420, regulatoryCapital: 3500, rwa: 27600,
        ocf: 870, capex: 140, sharesOutstanding: 1_100_000_000,
      },
    },
  },
  {
    company: 'Jamuna Unnayan Sangstha (sample MFI)',
    industry: 'Microfinance',
    entity: 'mfi',
    currency: 'BDT',
    unit: 'lakh',
    periodMonths: 12,
    current: {
      label: 'FY 2024-25',
      v: {
        interestIncome: 4120, nonInterestIncome: 210, interestExpense: 1380, opex: 1690, loanLossProvision: 260, tax: 0,
        cash: 1250, investments: 1900, loans: 18600, nonCurrentAssets: 720, deposits: 7900, longTermDebt: 8100, otherCurrentLiabilities: 640,
        equity: 5830, retainedEarnings: 4100, npl: 790, loanLossReserve: 620, ocf: 1010, capex: 95,
      },
    },
    prior: {
      label: 'FY 2023-24',
      v: {
        interestIncome: 3640, nonInterestIncome: 180, interestExpense: 1210, opex: 1530, loanLossProvision: 210, tax: 0,
        cash: 1100, investments: 1650, loans: 16300, nonCurrentAssets: 680, deposits: 6950, longTermDebt: 7250, otherCurrentLiabilities: 560,
        equity: 4970, retainedEarnings: 3230, npl: 610, loanLossReserve: 540, ocf: 860, capex: 80,
      },
    },
  },
];
