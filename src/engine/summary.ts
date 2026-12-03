import { Dataset, ENTITY_LABEL } from './fields';
import { Analysis } from './ratios';
import { Check } from './checks';
import { currencyTag, fmtRatio, money, nfmt } from './format';

export interface SummaryBlock {
  heading: string;
  body: string[];
}

function growthText(cur: number, pri: number): string {
  if (!pri) return 'n/a';
  const g = (cur - pri) / Math.abs(pri);
  return `${g >= 0 ? '+' : '−'}${nfmt.nf1.format(Math.abs(g) * 100)}%`;
}

export function buildSummary(ds: Dataset, a: Analysis, checks: Check[]): SummaryBlock[] {
  const tag = currencyTag(ds);
  const c = a.cur, p = a.pri;
  const blocks: SummaryBlock[] = [];
  const topLine = ds.entity === 'corporate' ? c.revenue : c.totalOperatingIncome;
  const topLineP = ds.entity === 'corporate' ? p.revenue : p.totalOperatingIncome;
  const topName = ds.entity === 'corporate' ? 'Revenue' : 'Total operating income';

  blocks.push({
    heading: 'Overview',
    body: [
      `${ds.company} · ${ENTITY_LABEL[ds.entity]}${ds.industry ? ' · ' + ds.industry : ''}. ${ds.current.label} vs ${ds.prior.label}, figures in ${tag}${ds.periodMonths !== 12 ? ` (${ds.periodMonths}-month period, annualised where relevant)` : ''}.`,
      `${topName} ${money(topLine)} (${growthText(topLine, topLineP)} YoY); net profit ${money(c.netProfit)} (${growthText(c.netProfit, p.netProfit)} YoY)${c.netProfitIsReported ? '' : ', calculated from line items'}.`,
      a.healthScore !== null
        ? `Health score ${a.healthScore}/100: ${a.counts.Healthy} healthy, ${a.counts.Watch} watch, ${a.counts.Risk} risk metrics.`
        : 'Not enough data for a health score yet.',
    ],
  });

  if (a.dupont.roe !== null) {
    blocks.push({
      heading: 'DuPont ROE',
      body: [
        `ROE ${fmtRatio(a.dupont.roe, 'pct', ds)} = net margin ${fmtRatio(a.dupont.npm, 'pct', ds)} × asset turnover ${fmtRatio(a.dupont.assetTurnover, 'x', ds)} × equity multiplier ${fmtRatio(a.dupont.equityMultiplier, 'x', ds)}.`,
        a.dupont.equityMultiplier !== null && a.dupont.equityMultiplier > 3 && ds.entity === 'corporate'
          ? 'Returns lean heavily on leverage (equity multiplier above 3x).'
          : a.dupont.npm !== null && a.dupont.npm < 0.03 && ds.entity === 'corporate'
            ? 'Thin margins are the main drag on returns.'
            : 'Returns are driven by a balance of margin, asset use and leverage.',
      ],
    });
  }

  const risks = a.ratios.filter((r) => r.status === 'Risk');
  const watch = a.ratios.filter((r) => r.status === 'Watch');
  const strengths = a.ratios.filter((r) => r.status === 'Healthy');
  blocks.push({
    heading: 'Strengths',
    body: strengths.length ? strengths.slice(0, 6).map((r) => `${r.name}: ${fmtRatio(r.current, r.unit, ds)} (${r.benchmark}).`) : ['None of the tracked ratios meet the healthy benchmark.'],
  });
  blocks.push({
    heading: 'Attention areas',
    body: [...risks, ...watch].length
      ? [...risks, ...watch].slice(0, 8).map((r) => `${r.status === 'Risk' ? 'RISK' : 'Watch'}: ${r.name} ${fmtRatio(r.current, r.unit, ds)} (${r.benchmark}). ${r.meaning}`)
      : ['All rated metrics meet benchmark thresholds.'],
  });

  if (a.piotroski) {
    blocks.push({
      heading: 'Piotroski F-score',
      body: [`${a.piotroski.score} of ${a.piotroski.tested} tests passed.`, ...a.piotroski.signals.filter((s) => s.pass !== null).map((s) => `${s.pass ? '✔' : '✘'} ${s.name}`)],
    });
  }

  if (checks.length) {
    blocks.push({ heading: 'Data checks', body: checks.map((c) => `${c.level.toUpperCase()}: ${c.title}. ${c.detail}`) });
  }
  blocks.push({
    heading: 'Note',
    body: ['Benchmarks are general rules of thumb, not industry-specific or regulatory determinations. Verify against sector peers and current Bangladesh Bank / BSEC / MRA guidelines before making decisions.'],
  });
  return blocks;
}

export function summaryText(ds: Dataset, blocks: SummaryBlock[]): string {
  return [`EXECUTIVE FINANCIAL BRIEF: ${ds.company.toUpperCase()}`, '', ...blocks.flatMap((b) => [b.heading.toUpperCase(), ...b.body.map((l) => `  • ${l}`), ''])].join('\n');
}
