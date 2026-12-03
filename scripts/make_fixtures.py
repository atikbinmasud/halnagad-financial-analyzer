"""Generate realistic test documents for the importer (dev only).

Run: python3 scripts/make_fixtures.py   (needs reportlab, openpyxl, python-docx, qpdf, libreoffice)
"""
import os, subprocess, shutil, json
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import openpyxl
from docx import Document

OUT = os.path.join(os.path.dirname(__file__), '..', 'tests', 'fixtures')
os.makedirs(OUT, exist_ok=True)
pdfmetrics.registerFont(TTFont('DV', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('DVB', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))

M = 1_000_000

def f(n):
    if n is None: return ''
    if n == 0: return '-'
    s = f"{abs(n):,.0f}"
    return f"({s})" if n < 0 else s

# (label, note, current, prior, style)  style: H=heading, B=bold total, None=line
BS = [
    ('ASSETS', None, None, None, 'H'),
    ('Non-current assets', None, None, None, 'H'),
    ('Property, plant and equipment', '4', 8250*M, 7900*M, None),
    ('Right-of-use assets', '5', 310*M, 290*M, None),
    ('Capital work-in-progress', '6', 420*M, 180*M, None),
    ('Investment in associate', '7', 150*M, 150*M, None),
    ('Total non-current assets', None, 9130*M, 8520*M, 'B'),
    ('Current assets', None, None, None, 'H'),
    ('Inventories', '8', 1980*M, 1720*M, None),
    ('Trade and other receivables', '9', 1450*M, 1310*M, None),
    ('Advances, deposits and prepayments', '10', 640*M, 590*M, None),
    ('Investment in FDR', '11', 500*M, 300*M, None),
    ('Cash and cash equivalents', '12', 730*M, 610*M, None),
    ('Total current assets', None, 5300*M, 4530*M, 'B'),
    ('TOTAL ASSETS', None, 14430*M, 13050*M, 'B'),
    ('EQUITY AND LIABILITIES', None, None, None, 'H'),
    ("Shareholders' equity", None, None, None, 'H'),
    ('Share capital', '13', 2500*M, 2500*M, None),
    ('Revaluation reserve', None, 1100*M, 1100*M, None),
    ('Retained earnings', None, 4450*M, 3610*M, None),
    ('Total equity', None, 8050*M, 7210*M, 'B'),
    ('Non-current liabilities', None, None, None, 'H'),
    ('Long-term borrowings - non-current portion', '14', 2100*M, 2400*M, None),
    ('Lease liabilities - non-current portion', None, 240*M, 230*M, None),
    ('Deferred tax liabilities', '15', 410*M, 380*M, None),
    ('Total non-current liabilities', None, 2750*M, 3010*M, 'B'),
    ('Current liabilities', None, None, None, 'H'),
    ('Trade and other payables', '16', 1180*M, 1050*M, None),
    ('Short-term borrowings', '17', 1520*M, 1100*M, None),
    ('Current portion of long-term borrowings', None, 300*M, 300*M, None),
    ('Lease liabilities - current portion', None, 60*M, 50*M, None),
    ('Provision for income tax', None, 420*M, 280*M, None),
    ("Workers' profit participation fund", None, 150*M, 50*M, None),
    ('Total current liabilities', None, 3630*M, 2830*M, 'B'),
    ('Total equity and liabilities', None, 14430*M, 13050*M, 'B'),
]
IS = [
    ('Revenue', '18', 12480*M, 10950*M, None),
    ('Cost of sales', '19', -8860*M, -7890*M, None),
    ('Gross profit', None, 3620*M, 3060*M, 'B'),
    ('Administrative expenses', '20', -610*M, -560*M, None),
    ('Selling and distribution expenses', '21', -840*M, -790*M, None),
    ('Operating profit', None, 2170*M, 1710*M, 'B'),
    ('Finance costs', '22', -380*M, -410*M, None),
    ('Other income', '23', 95*M, 60*M, None),
    ('Share of profit of associate', None, 15*M, 10*M, None),
    ('Profit before contribution to WPPF', None, 1900*M, 1370*M, 'B'),
    ('Contribution to WPPF', None, -95*M, -68.5*M, None),
    ('Profit before tax', None, 1805*M, 1301.5*M, 'B'),
    ('Income tax expense', None, None, None, 'H'),
    ('Current tax', None, -420*M, -300*M, None),
    ('Deferred tax', None, -30*M, -25*M, None),
    ('Profit for the year', None, 1355*M, 976.5*M, 'B'),
    ('Other comprehensive income', None, 0, 0, None),
    ('Total comprehensive income for the year', None, 1355*M, 976.5*M, 'B'),
    ('Earnings per share (EPS)', '24', 5.42, 3.91, None),
]
CF = [
    ('Cash flows from operating activities', None, None, None, 'H'),
    ('Receipts from customers', None, 12340*M, 10800*M, None),
    ('Payments to suppliers and employees', None, -10020*M, -9010*M, None),
    ('Interest paid', None, -370*M, -400*M, None),
    ('Income tax paid', None, -280*M, -150*M, None),
    ('Net cash generated from operating activities', None, 1670*M, 1240*M, 'B'),
    ('Cash flows from investing activities', None, None, None, 'H'),
    ('Acquisition of property, plant and equipment', None, -980*M, -760*M, None),
    ('Investment in FDR', None, -200*M, -100*M, None),
    ('Net cash used in investing activities', None, -1180*M, -860*M, 'B'),
    ('Cash flows from financing activities', None, None, None, 'H'),
    ('Dividend paid', None, -625*M, -500*M, None),
    ('Net cash used in financing activities', None, -370*M, -380*M, 'B'),
    ('Net increase in cash and cash equivalents', None, 120*M, 0, None),
    ('Opening cash and cash equivalents', None, 610*M, 610*M, None),
    ('Closing cash and cash equivalents', None, 730*M, 610*M, 'B'),
]
EXPECTED = dict(revenue=12480*M, cogs=8860*M, opex=1450*M, interestExpense=380*M, otherIncome=110*M, otherExpenses=95*M,
                tax=450*M, netProfitReported=1355*M, cash=730*M, receivables=1450*M, inventory=1980*M, otherCurrentAssets=1140*M,
                nonCurrentAssets=9130*M, totalCurrentAssetsR=5300*M, totalAssetsR=14430*M, payables=1180*M, shortTermDebt=1880*M,
                otherCurrentLiabilities=570*M, longTermDebt=2340*M, otherNonCurrentLiabilities=410*M, totalCurrentLiabilitiesR=3630*M,
                equity=8050*M, retainedEarnings=4450*M, ocf=1670*M, capex=980*M)
EXPECTED_PRIOR = dict(revenue=10950*M, equity=7210*M, cogs=7890*M, tax=325*M, otherExpenses=68.5*M, ocf=1240*M)

def statement(c, title, rows, page_title='RUPALI CEMENT PLC', sub='As at 30 June 2025', hdr=('30 June 2025', '30 June 2024')):
    w, h = A4
    y = h - 60
    c.setFont('DVB', 13); c.drawString(50, y, page_title); y -= 18
    c.setFont('DVB', 11); c.drawString(50, y, title); y -= 15
    c.setFont('DV', 9); c.drawString(50, y, sub); y -= 22
    c.setFont('DVB', 9)
    c.drawString(310, y, 'Notes'); c.drawRightString(450, y, hdr[0]); c.drawRightString(545, y, hdr[1]); y -= 12
    c.setFont('DV', 8); c.drawRightString(450, y, 'Taka'); c.drawRightString(545, y, 'Taka'); y -= 16
    for label, note, cur, pri, style in rows:
        c.setFont('DVB' if style in ('H', 'B') else 'DV', 9)
        c.drawString(50 if style else 62, y, label)
        if note: c.drawString(315, y, note)
        if cur is not None:
            c.drawRightString(450, y, f(cur) if abs(cur) >= 100 else (f"{cur:.2f}" if cur else '-'))
            c.drawRightString(545, y, f(pri) if abs(pri) >= 100 else (f"{pri:.2f}" if pri else '-'))
        y -= 14
    c.setFont('DV', 7); c.drawString(50, 40, 'The annexed notes form an integral part of these financial statements.')
    c.showPage()

def make_annual_pdf(path):
    c = canvas.Canvas(path, pagesize=A4)
    c.setTitle('Rupali Cement PLC Annual Report 2024-25')
    c.setFont('DVB', 22); c.drawString(80, 600, 'Rupali Cement PLC'); c.setFont('DV', 14); c.drawString(80, 570, 'Annual Report 2024-2025'); c.showPage()
    # contents
    c.setFont('DVB', 14); c.drawString(50, 780, 'Contents'); c.setFont('DV', 10)
    for i, (t, p) in enumerate([('Directors’ Report', 3), ('Five Years Financial Summary', 4), ('Statement of Financial Position', 5), ('Statement of Profit or Loss and Other Comprehensive Income', 6), ('Statement of Cash Flows', 7), ('Notes to the Financial Statements', 10)]):
        c.drawString(60, 750 - i * 18, t); c.drawRightString(540, 750 - i * 18, str(p))
    c.showPage()
    # directors' report narrative
    c.setFont('DVB', 14); c.drawString(50, 780, 'Directors’ Report to the Shareholders'); c.setFont('DV', 10)
    lines = ['During the year the Company achieved revenue of Tk 12,480 million against Tk 10,950 million in the previous year,',
             'a growth of 14%. Net profit after tax stood at Tk 1,355 million.',
             'Net cash generated from operating activities 1,670 million taka was used for expansion.',
             'Cash and cash equivalents 730',
             ]
    for i, l in enumerate(lines): c.drawString(50, 750 - i * 15, l)
    c.showPage()
    # five-year summary (OTHER section, in million)
    c.setFont('DVB', 13); c.drawString(50, 780, 'Five Years Financial Summary'); c.setFont('DV', 9)
    c.drawString(50, 760, 'Taka in million')
    yrs = ['2024-25', '2023-24', '2022-23', '2021-22', '2020-21']
    for j, yv in enumerate(yrs): c.drawRightString(300 + j * 60, 740, yv)
    for i, (l, vals) in enumerate([('Revenue', [12480, 10950, 9870, 8650, 7900]), ('Gross profit', [3620, 3060, 2800, 2500, 2300]), ('Total equity', [8050, 7210, 6600, 6100, 5700]), ('Total assets', [14430, 13050, 12000, 11000, 10400])]):
        c.drawString(50, 720 - i * 14, l)
        for j, v in enumerate(vals): c.drawRightString(300 + j * 60, 720 - i * 14, f"{v:,}")
    c.showPage()
    statement(c, 'Consolidated Statement of Financial Position', BS)
    statement(c, 'Consolidated Statement of Profit or Loss and Other Comprehensive Income', IS, sub='For the year ended 30 June 2025', hdr=('2024-25', '2023-24'))
    statement(c, 'Consolidated Statement of Cash Flows', CF, sub='For the year ended 30 June 2025', hdr=('2024-25', '2023-24'))
    # separate (company-only) set: different numbers, must be skipped
    bs2 = [(l, n, (cu * 0.9 if cu else cu), (pr * 0.9 if pr else pr), s) for (l, n, cu, pr, s) in BS]
    is2 = [(l, n, (cu * 0.9 if cu and abs(cu) > 100 else cu), (pr * 0.9 if pr and abs(pr) > 100 else pr), s) for (l, n, cu, pr, s) in IS]
    statement(c, 'Separate Statement of Financial Position', bs2)
    statement(c, 'Separate Statement of Profit or Loss and Other Comprehensive Income', is2, sub='For the year ended 30 June 2025', hdr=('2024-25', '2023-24'))
    # notes
    c.setFont('DVB', 12); c.drawString(50, 780, 'Notes to the Financial Statements'); c.setFont('DV', 9)
    nl = [('18. Revenue', None, None), ('Local sales', 11980*M, 10600*M), ('Export sales', 500*M, 350*M), ('Total', 12480*M, 10950*M),
          ('20. Administrative expenses', None, None), ('Salaries and allowances', 300*M, 280*M), ('Depreciation', 40*M, 35*M), ('Office rent', 25*M, 22*M)]
    for i, (l, a, b) in enumerate(nl):
        c.drawString(50, 750 - i * 14, l)
        if a is not None: c.drawRightString(450, 750 - i * 14, f(a)); c.drawRightString(545, 750 - i * 14, f(b))
    c.showPage()
    c.save()

def make_docx(path, rows_sets):
    d = Document()
    d.add_heading('RUPALI CEMENT PLC', 1)
    for title, rows, hdr in rows_sets:
        d.add_heading(title, 2)
        d.add_paragraph('Amount in Taka')
        t = d.add_table(rows=1, cols=4)
        t.rows[0].cells[0].text = 'Particulars'; t.rows[0].cells[1].text = 'Notes'; t.rows[0].cells[2].text = hdr[0]; t.rows[0].cells[3].text = hdr[1]
        for label, note, cur, pri, style in rows:
            r = t.add_row().cells
            r[0].text = label; r[1].text = note or ''
            if cur is not None:
                r[2].text = f(cur) if abs(cur) >= 100 else f"{cur:.2f}"; r[3].text = f(pri) if abs(pri) >= 100 else f"{pri:.2f}"
    d.save(path)

# ---- bank (xlsx, oldest year first, Bangladesh Bank format) ----
CR = 10_000_000
BANK_BS = [
    ('PROPERTY AND ASSETS', None, None),
    ('Cash', 1450*CR, 1300*CR),
    ('In hand (including foreign currencies)', 250*CR, 230*CR),
    ('Balance with Bangladesh Bank and its agent bank(s)', 1200*CR, 1070*CR),
    ('Balance with other banks and financial institutions', 900*CR, 820*CR),
    ('Money at call and on short notice', 300*CR, 280*CR),
    ('Investments', 7800*CR, 7100*CR),
    ('Loans and advances', 29400*CR, 27200*CR),
    ('Loans, cash credits, overdrafts, etc.', 27900*CR, 25800*CR),
    ('Bills purchased and discounted', 1500*CR, 1400*CR),
    ('Fixed assets including premises, furniture and fixtures', 950*CR, 930*CR),
    ('Other assets', 700*CR, 670*CR),
    ('Non-banking assets', 0, 0),
    ('Total property and assets', 41500*CR, 38300*CR),
    ('LIABILITIES AND CAPITAL', None, None),
    ('Borrowings from other banks, financial institutions and agents', 2100*CR, 2300*CR),
    ('Subordinated debt', 900*CR, 900*CR),
    ('Deposits and other accounts', 33100*CR, 30500*CR),
    ('Other liabilities', 2350*CR, 1900*CR),
    ('Total liabilities', 38450*CR, 35600*CR),
    ("Shareholders' equity", None, None),
    ('Paid up capital', 1150*CR, 1100*CR),
    ('Statutory reserve', 920*CR, 780*CR),
    ('Retained earnings', 980*CR, 820*CR),
    ("Total shareholders' equity", 3050*CR, 2700*CR),
    ("Total liabilities and shareholders' equity", 41500*CR, 38300*CR),
]
BANK_PL = [
    ('Interest income', 3450*CR, 2980*CR),
    ('Interest paid on deposits and borrowings etc.', -2310*CR, -2050*CR),
    ('Net interest income', 1140*CR, 930*CR),
    ('Investment income', 620*CR, 570*CR),
    ('Commission, exchange and brokerage', 290*CR, 260*CR),
    ('Other operating income', 70*CR, 60*CR),
    ('Total operating income', 2120*CR, 1820*CR),
    ('Salaries and allowances', -560*CR, -510*CR),
    ('Rent, taxes, insurance, electricity etc.', -140*CR, -130*CR),
    ('Other expenses', -320*CR, -300*CR),
    ('Total operating expenses', -1020*CR, -940*CR),
    ('Profit before provision', 1100*CR, 880*CR),
    ('Provision for loans and advances', -350*CR, -280*CR),
    ('Provision for diminution in value of investments', -40*CR, -30*CR),
    ('Total provision', -390*CR, -310*CR),
    ('Profit before taxation', 710*CR, 570*CR),
    ('Provision for taxation', -330*CR, -290*CR),
    ('Net profit after taxation', 380*CR, 280*CR),
]
BANK_EXPECTED = dict(interestIncome=3450*CR, interestExpense=2310*CR, nonInterestIncome=980*CR, opex=1020*CR, loanLossProvision=390*CR,
                     tax=330*CR, netProfitReported=380*CR, cash=2650*CR, investments=7800*CR, loans=29400*CR, deposits=33100*CR,
                     shortTermDebt=2100*CR, longTermDebt=900*CR, otherCurrentLiabilities=2350*CR, equity=3050*CR, totalAssetsR=41500*CR,
                     totalLiabilitiesR=38450*CR, nonCurrentAssets=1650*CR, retainedEarnings=980*CR)

def make_bank_xlsx(path):
    wb = openpyxl.Workbook()
    ws = wb.active; ws.title = 'Balance Sheet'
    ws.append(['Padma Commercial Bank PLC'])
    ws.append(['Balance Sheet as at 31 December 2025'])
    ws.append(['Particulars', 'Notes', '31.12.2024', '31.12.2025'])  # oldest first!
    for i, (l, cur, pri) in enumerate(BANK_BS):
        ws.append([l, str(i + 3) if cur is not None and i % 3 == 0 else None, pri, cur])
    ws2 = wb.create_sheet('P&L')
    ws2.append(['Padma Commercial Bank PLC'])
    ws2.append(['Profit and Loss Account for the year ended 31 December 2025'])
    ws2.append(['Particulars', 'Notes', 2024, 2025])
    for l, cur, pri in BANK_PL:
        ws2.append([l, None, pri, cur])
    wb.save(path)

# ---- MFI (CSV semicolon + ODS) ----
L = 100_000
MFI_ROWS = [
    ('Jamuna Unnayan Sangstha', None, None),
    ('Statement of Financial Position as at 30 June 2025', None, None),
    ('Particulars', '2024-25', '2023-24'),
    ('Cash in hand', 50*L, 40*L),
    ('Cash at bank', 1200*L, 1060*L),
    ('Investment in FDR', 1900*L, 1650*L),
    ('Loans to members', 18600*L, 16300*L),
    ('Fixed assets', 520*L, 500*L),
    ('Other assets', 200*L, 180*L),
    ('Total assets', 22470*L, 19730*L),
    ('Capital fund', 1730*L, 1740*L),
    ('Cumulative surplus', 4100*L, 3230*L),
    ('Total capital fund', 5830*L, 4970*L),
    ("Members' savings deposits", 7900*L, 6950*L),
    ('Loan from PKSF', 6100*L, 5350*L),
    ('Loan from banks', 2000*L, 1900*L),
    ('Loan loss provision', 620*L, 540*L),
    ('Other liabilities', 20*L, 20*L),
    ('Total liabilities', 16640*L, 14760*L),
    ('Statement of Income and Expenditure for the year ended 30 June 2025', None, None),
    ('Particulars', '2024-25', '2023-24'),
    ('Service charge on loans', 4120*L, 3640*L),
    ('Bank interest', 150*L, 130*L),
    ('Other income', 60*L, 50*L),
    ('Total income', 4330*L, 3820*L),
    ('Interest on members savings', 580*L, 510*L),
    ('Service charge on PKSF loan', 800*L, 700*L),
    ('Salary and allowances', 1100*L, 1000*L),
    ('Office rent', 190*L, 170*L),
    ('Travelling and conveyance', 150*L, 140*L),
    ('Depreciation', 90*L, 80*L),
    ('Other operating expenses', 160*L, 140*L),
    ('Loan loss provision expense', 260*L, 210*L),
    ('Total expenditure', 3330*L, 2950*L),
    ('Excess of income over expenditure', 1000*L, 870*L),
    ('Portfolio at risk (overdue loans)', 790*L, 610*L),
]
MFI_EXPECTED = dict(interestIncome=4120*L, nonInterestIncome=210*L, interestExpense=1380*L, opex=1690*L, loanLossProvision=260*L,
                    netProfitReported=1000*L, cash=1250*L, investments=1900*L, loans=18600*L, deposits=7900*L, longTermDebt=8100*L,
                    equity=5830*L, retainedEarnings=4100*L, npl=790*L, loanLossReserve=620*L, totalAssetsR=22470*L)

def make_mfi_csv(path):
    with open(path, 'w', encoding='utf-8') as fh:
        for l, a, b in MFI_ROWS:
            def cell(v):
                if v is None: return ''
                return v if isinstance(v, str) else f"{v:,.0f}".replace(',', '')
            fh.write(';'.join([l, cell(a), cell(b)]) + '\n')

def soffice(src, fmt, outdir):
    subprocess.run(['soffice', '--headless', '--convert-to', fmt, '--outdir', outdir, src], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def make_bank_notes_pdf(path):
    c = canvas.Canvas(path, pagesize=A4)
    rows_bs = [('PROPERTY AND ASSETS', None, None, 'H')] + [(l, a, b, None) for (l, a, b) in BANK_BS[1:13] if a is not None] + [('Total property and assets', 41500*CR, 38300*CR, 'B')] + \
              [(l, a, b, None) for (l, a, b) in BANK_BS[15:19]] + [('Total liabilities', 38450*CR, 35600*CR, 'B'), ("Total shareholders' equity", 3050*CR, 2700*CR, 'B')]
    statement(c, 'Balance Sheet', [(l, None, a, b, st) for (l, a, b, st) in rows_bs], page_title='PADMA COMMERCIAL BANK PLC', sub='As at 31 December 2025', hdr=('31.12.2025', '31.12.2024'))
    statement(c, 'Profit and Loss Account', [(l, None, a, b, None) for (l, a, b) in BANK_PL], page_title='PADMA COMMERCIAL BANK PLC', sub='For the year ended 31 December 2025', hdr=('2025', '2024'))
    c.setFont('DVB', 12); c.drawString(50, 790, 'Notes to the Financial Statements'); c.setFont('DV', 9)
    c.drawRightString(450, 765, '2025'); c.drawRightString(545, 765, '2024')
    lines = [('7.1 Classification of loans and advances', None, None, None),
             ('Unclassified', None, None, None), ('Standard', 25900*CR, 24300*CR, None), ('Special mention account', 1030*CR, 860*CR, None),
             ('Classified', None, None, None), ('Sub-standard', 420*CR, 380*CR, None), ('Doubtful', 310*CR, 260*CR, None), ('Bad/Loss', 1740*CR, 1400*CR, None),
             ('Total', 29400*CR, 27200*CR, None),
             ('13.1 Provision maintained against loans and advances', None, None, None),
             ('Specific provision', 1350*CR, 1180*CR, None), ('General provision', 260*CR, 240*CR, None),
             ('17 Capital to Risk-weighted Asset Ratio (CRAR) under Basel III', None, None, None),
             ('Common Equity Tier 1 (CET1) capital', 2900*CR, 2600*CR, None), ('Additional Tier 1 capital', 0, 0, None),
             ('Total Tier 1 capital', 2900*CR, 2600*CR, None), ('Total Tier 2 capital', 1000*CR, 900*CR, None),
             ('Total risk-weighted assets (RWA)', 29800*CR, 27600*CR, None),
             ('Capital to risk-weighted asset ratio (CRAR)', '13.09%', '12.68%', None)]
    y = 745
    for l, a, b, _ in lines:
        c.drawString(50, y, l)
        if a is not None:
            c.drawRightString(450, y, a if isinstance(a, str) else f(a)); c.drawRightString(545, y, b if isinstance(b, str) else f(b))
        y -= 14
    c.showPage(); c.save()

def make_multiyear_xlsx(path):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Financials'
    ws.append(['Karnaphuli Foods PLC']); ws.append(['Statement of Profit or Loss (Taka in million)'])
    ws.append(['Particulars', 'FY2022', 'FY2023', 'FY2024', 'FY2025'])
    data = [('Revenue', [3800, 4300, 4900, 5600]), ('Cost of sales', [-2700, -3050, -3420, -3880]), ('Administrative expenses', [-260, -280, -300, -330]),
            ('Selling and distribution expenses', [-310, -350, -400, -450]), ('Finance costs', [-90, -100, -95, -85]), ('Income tax expense', [-110, -130, -170, -210]),
            ('Profit for the year', [330, 390, 515, 645])]
    for l, v in data: ws.append([l] + v)
    ws.append([]); ws.append(['Statement of Financial Position (Taka in million)']); ws.append(['Particulars', 'FY2022', 'FY2023', 'FY2024', 'FY2025'])
    bs = [('Inventories', [700, 760, 820, 900]), ('Trade receivables', [420, 470, 520, 590]), ('Cash and cash equivalents', [150, 180, 230, 310]),
          ('Total current assets', [1450, 1590, 1780, 2000]), ('Total assets', [4100, 4400, 4800, 5300]), ('Trade payables', [380, 410, 450, 500]),
          ('Short-term borrowings', [600, 620, 560, 500]), ('Total current liabilities', [1150, 1200, 1210, 1240]), ('Total equity', [2300, 2560, 2950, 3420])]
    for l, v in bs: ws.append([l] + v)
    wb.save(path)

if __name__ == '__main__':
    p = os.path.join(OUT, 'rupali_annual_report.pdf'); make_annual_pdf(p)
    subprocess.run(['qpdf', '--encrypt', '', 'owner-secret', '256', '--extract=n', '--modify=none', '--', p, os.path.join(OUT, 'rupali_secured_aes256.pdf')], check=True)
    subprocess.run(['qpdf', '--allow-weak-crypto', '--encrypt', '', 'owner-secret', '128', '--use-aes=n', '--extract=n', '--', p, os.path.join(OUT, 'rupali_secured_rc4.pdf')], check=True)
    subprocess.run(['qpdf', '--encrypt', 'open-me', 'owner-secret', '256', '--', p, os.path.join(OUT, 'rupali_password.pdf')], check=True)
    subprocess.run(['qpdf', '--object-streams=generate', p, os.path.join(OUT, 'rupali_objstm.pdf')], check=True)
    d = os.path.join(OUT, 'rupali_statements.docx')
    make_docx(d, [('Statement of Financial Position as at 30 June 2025', BS, ('2025', '2024')),
                  ('Statement of Profit or Loss for the year ended 30 June 2025', IS, ('2025', '2024')),
                  ('Statement of Cash Flows for the year ended 30 June 2025', CF, ('2025', '2024'))])
    tmp = '/tmp/fx'; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    soffice(d, 'doc', tmp); shutil.copy(os.path.join(tmp, 'rupali_statements.doc'), os.path.join(OUT, 'rupali_statements.doc'))
    soffice(d, 'pdf', tmp); shutil.copy(os.path.join(tmp, 'rupali_statements.pdf'), os.path.join(OUT, 'rupali_libreoffice.pdf'))
    b = os.path.join(OUT, 'padma_bank.xlsx'); make_bank_xlsx(b)
    soffice(b, 'xls', tmp); shutil.copy(os.path.join(tmp, 'padma_bank.xls'), os.path.join(OUT, 'padma_bank.xls'))
    m = os.path.join(OUT, 'jamuna_mfi.csv'); make_mfi_csv(m)
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Accounts'
    for l, a, b2 in MFI_ROWS: ws.append([l, a, b2])
    wb.save(os.path.join(tmp, 'jamuna_mfi.xlsx')); soffice(os.path.join(tmp, 'jamuna_mfi.xlsx'), 'ods', tmp)
    if os.path.exists(os.path.join(tmp, 'jamuna_mfi.ods')): shutil.copy(os.path.join(tmp, 'jamuna_mfi.ods'), os.path.join(OUT, 'jamuna_mfi.ods'))
    make_bank_notes_pdf(os.path.join(OUT, 'padma_bank_annual_report.pdf'))
    make_multiyear_xlsx(os.path.join(OUT, 'karnaphuli_4yr.xlsx'))
    c = canvas.Canvas(os.path.join(OUT, 'rupali_annual_report_2023.pdf'), pagesize=A4)
    older = lambda rows: [(l, n, (cu * 0.8 if cu and abs(cu) > 100 else cu), (pr * 0.8 if pr and abs(pr) > 100 else pr), st) for (l, n, cu, pr, st) in rows]
    statement(c, 'Statement of Financial Position', older([(l, n, pr, pr, st) for (l, n, cu, pr, st) in BS]), sub='As at 30 June 2023', hdr=('30 June 2023', '30 June 2022'))
    statement(c, 'Statement of Profit or Loss', older([(l, n, pr, pr, st) for (l, n, cu, pr, st) in IS]), sub='For the year ended 30 June 2023', hdr=('2022-23', '2021-22'))
    c.save()
    json.dump({'corporate': EXPECTED, 'corporatePrior': EXPECTED_PRIOR, 'bank': BANK_EXPECTED, 'mfi': MFI_EXPECTED}, open(os.path.join(OUT, 'expected.json'), 'w'), indent=1)
    print('fixtures written to', os.path.abspath(OUT))
