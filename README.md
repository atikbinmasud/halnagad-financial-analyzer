# Halnagad (হালনাগাদ) 1.3: financial statement analyzer

Portable, offline financial statement analyzer for **listed companies, banks/NBFIs and microfinance institutions**, built for Bangladeshi (IFRS / Bangladesh Bank / MRA) statements but works with any IFRS or US-GAAP filing.

**Windows (recommended):** download [`Halnagad-Setup.exe`](https://github.com/atikbinmasud/halnagad-financial-analyzer/releases/latest/download/Halnagad-Setup.exe) and open it. It installs for your account only, needs no admin rights, and updates itself.
**Windows (portable):** download [`Halnagad.exe`](https://github.com/atikbinmasud/halnagad-financial-analyzer/releases/latest/download/Halnagad.exe) and double-click it. One file, no install, and it never goes online.
**Linux:** download and extract [`halnagad-linux.tar.gz`](https://github.com/atikbinmasud/halnagad-financial-analyzer/releases/latest/download/halnagad-linux.tar.gz), run `./halnagad.sh` (needs Python 3).

## What it imports

| Source | Formats | Notes |
|---|---|---|
| Annual / quarterly report PDFs | `.pdf` | Text is rebuilt from exact character positions, so table rows stay intact. Works with Word, InDesign, Crystal and LibreOffice exports, CID/Unicode fonts and compressed object streams. |
| "Secured" DSE-style PDFs | `.pdf` | Copy-protected PDFs (RC4 / AES-128 / AES-256, empty open password) open directly. Password-protected PDFs ask for the password. |
| Scanned statements | `.pdf` (image) | Built-in offline OCR (Tesseract, English + Bangla). Deskews, fixes O→0 / l→1 errors, and OCRs only the pages without text. |
| Excel | `.xlsx` `.xlsm` `.xlsb` `.xls` (97-2003 and older BIFF), Excel 2003 XML, `.ods` | Every sheet is read; sheet names ("BS", "P&L"…) count as statement headings. Spreadsheets are parsed in an isolated worker. |
| Word / text | `.docx` `.doc` (97-2003) `.rtf` `.txt` `.csv` `.tsv` | Delimiter sniffing, unquoted "12,500,000" CSV repair, fixed-width text. |
| Web & structured | `.html` (incl. "xls" files that are really HTML), **XBRL** and **inline XBRL** (IFRS + US-GAAP tags), **Tally ERP XML** | XBRL is mapped by concept tag, with scale, sign and dimensional contexts handled. |
| Paste | any copied table | Bengali digits (০-৯), lakh grouping (1,23,45,678), brackets, "-" for nil. |

### How mapping works (and why it's reliable)
- **Statement sections:** the balance sheet, income statement and cash flow are detected from their headings. Directors' report text, five-year summaries and notes are given low priority. A second (separate/company-only) set of statements is skipped, so consolidated figures are used.
- **Rules per entity:** around 100 rules cover the common label variants (corporate, conventional bank, Islamic bank and MFI). For example, "Revenue reserve" is not revenue and "Total equity and liabilities" is not equity. Admin + selling expenses and current + deferred tax are summed, and lease liabilities are split into current and non-current.
- **Columns:** note columns are dropped; columns printed oldest-first are swapped; brackets and negative expenses are normalised; units ('000, lakh, crore, million) are taken from the statement headers, never from narrative text.
- **Totals beat guesses:** reported totals (total current assets/liabilities, non-current liabilities, total assets) are used to derive "other" lines so the balance sheet balances.
- **Audit trail:** every number shows the source line and page it came from. Unmapped lines with numbers are listed and can be assigned to a field in one click.

## What it analyses

- **Corporate (30+ metrics):** margins incl. EBITDA, ROA/ROE, liquidity, leverage, interest cover, Debt/EBITDA, DIO/DSO/DPO and the cash conversion cycle, FCF, cash conversion, CapEx cover, growth, **Altman Z″-score**, **Piotroski F-score**, and BSEC per-share metrics (**EPS, NAVPS, NOCFPS**, P/E, P/B).
- **Bank / NBFI:** NIM, yield vs cost of funds, cost-to-income, NPL ratio, provision coverage, credit cost, **CRAR**, equity/assets, **AD ratio**, liquid assets/deposits, deposit and loan growth. Islamic banks are handled too (investments = financing, profit paid on deposits).
- **MFI:** **OSS**, portfolio yield, PAR/overdue, loan-loss reserve and risk coverage, operating expense ratio, cost of funds, savings-to-loans, capital adequacy, leverage.
- DuPont ROE, a 0-100 health score, interim-period annualisation, and **data-quality checks** (balance-sheet identity, reported vs calculated profit, reversed periods, missing inputs).
- **Risk models:** **Beneish M-score** (8-variable earnings-manipulation screen) for companies; an indicative **CAMELS-style rating** (C, A, M, E, L; S needs market-risk data) for banks; **MRA checks** for MFIs, i.e. the 24% service-charge cap (2019 circular) and the 10% liquidity reserve on savings (MRA Rules 2010 s.34, amended 2022), plus best-practice checks.
- **Benchmarks:** general rules of thumb, **sector thresholds** for the DSE sectors (indicative, not computed DSE statistics), or **peer medians** computed from the companies you save in the same sector (3 or more needed).
- **Peer comparison:** side-by-side ratios for saved companies, with best/weakest highlighting and a median line.
- **Multi-year trends:** statements with 3+ year columns (e.g. five-year summaries) are kept, and several reports can be imported at once and merged into one history (the newer report wins where years overlap). Includes ratio trend lines, a year-by-year table and CAGR.
- **Valuation:** equity DCF (OCF − capex discounted at the cost of equity) with a cost-of-equity × terminal-growth sensitivity grid, and **justified P/B** (ROE − g)/(r − g) for banks and as a cross-check.
- **Stress test:** shock sales, input costs, loan rates or collections (companies), or bad loans, funding cost and withdrawals (banks and MFIs), and see profit, capital, cash and every ratio react live. It also finds how large each shock must be to cause a loss, push CRAR below 10% or push OSS below 100%. Illustrative, not an official supervisory test.
- **Notes tables:** bank NPL from the loan-classification table (sub-standard + doubtful + bad/loss), provisions held, Tier 1 + Tier 2 capital, RWA and the reported CRAR % are read from the notes.
- **Bangla interface** (EN / বাংলা switch). The generated report narrative and benchmark descriptions are still in English.
- Exports: **Excel workbook**, HTML report, CSV, print/PDF, and `.halnagad.json` case files. Saved companies are kept on the PC.

## Build from source

```powershell
# Windows (Node 20+ needed only for building)
powershell -ExecutionPolicy Bypass -File .\build.ps1     # tests → web build → release\Halnagad.exe
```
```bash
npm install
npm test            # 71 tests: every importer against real fixture files, notes tables, multi-year, OCR, risk models, valuation, saved-company storage, stress test
npm run dev         # live development in the browser
python3 scripts/make_fixtures.py   # regenerate test documents (reportlab, openpyxl, python-docx, qpdf, LibreOffice)
npm run build && ./scripts/build-linux.sh   # release/halnagad-linux.tar.gz
```

### Releasing
Push to `main` and the change becomes an update. The **Release** workflow runs the tests, builds the app, then installs, updates and uninstalls it on a real Windows machine. If all of that passes, it publishes a GitHub release, and installed copies pick it up. If anything fails, nothing is published. Changes to `.md` files alone do not publish.

The last version number goes up by one each time (1.3.0, 1.3.1, ...). For a bigger step, set `version` in `package.json`, e.g. `1.4.0`. The commit messages become the release notes. Pushes to other branches are built and checked but not published.

### Layout
```
src/engine/    field model, derived totals, ratio sets (corporate/bank/MFI), checks, summary, risk (Beneish/CAMELS/MRA), benchmarks, valuation, trends, stress
src/import/    readers (pdf, ocr, sheet, office, xbrl, text) → rows → mapper (sections, rules, units, plugs)
src/ui/        React screens: Import & review, Statements, Analysis, Trends, Compare, Charts, Stress test, Valuation, Report, Saved companies; i18n (EN/BN)
src/export/    Excel / HTML / CSV exporters
launcher/      Halnagad.cs: the portable Windows host (serves the embedded app on 127.0.0.1 only)
linux/         halnagad.py: the same host for Linux
tests/         vitest suites + fixtures (annual report PDF, secured PDFs, LibreOffice PDF, xlsx, xls, ods, csv, docx, doc, iXBRL, Tally, RTF)
```

### Install and updates
`Halnagad-Setup.exe` is the same program as `Halnagad.exe`; the name makes it install itself to `%LOCALAPPDATA%\Programs\Halnagad`. The installed copy asks GitHub for the newest version when it starts and every 6 hours. It downloads a newer one, checks its SHA-256 checksum, and uses it from the next start. That request is the only time it goes online, and no company data is sent. Turn it off with **Update automatically** in the tray menu. Uninstall from Windows Settings; saved companies are kept.

### How the .exe works
`Halnagad.exe` is a small .NET Framework 4.x host (about 11 MB including the embedded web app, PDF engine and OCR data). It serves the app on `127.0.0.1` only (requests addressed to any other host are refused) and opens it in a chromeless Edge/Chrome app window with its own profile. When the window closes, the exe exits. A tray icon can reopen the window. App data (saved companies) lives in `%LOCALAPPDATA%\Halnagad`; put an empty `portable.flag` file next to the exe, or run it from a USB drive, to keep data beside the exe instead.

## Disclaimer
Benchmarks are general rules of thumb, not industry-specific or regulatory determinations. Check them against sector peers and current Bangladesh Bank / BSEC / MRA guidelines.
