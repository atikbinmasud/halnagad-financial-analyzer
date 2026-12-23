import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { EntityType, FieldKey, fieldLabel, Statement, STATEMENT_LABEL, ENTITY_LABEL } from '../engine/fields';
import type { Category, Ratio, Status } from '../engine/ratios';
import type { BenchMode } from '../engine/benchmarks';

export type Lang = 'en' | 'bn';

// English text is the key; Bangla is looked up, falling back to English.
const BN: Record<string, string> = {
  // navigation & chrome
  'Import': 'ইমপোর্ট', 'Statements': 'বিবরণী', 'Analysis': 'বিশ্লেষণ', 'Charts': 'চার্ট', 'Trends': 'প্রবণতা', 'Compare': 'তুলনা',
  'Valuation': 'মূল্যায়ন', 'Report & export': 'রিপোর্ট ও এক্সপোর্ট', 'Saved companies': 'সংরক্ষিত প্রতিষ্ঠান', 'Financial analyzer': 'আর্থিক বিশ্লেষক', 'Made by': 'নির্মাতা:',
  'Match Windows': 'উইন্ডোজ অনুযায়ী', 'Light': 'লাইট', 'Dark': 'ডার্ক', 'offline': 'অফলাইন',
  // import
  'Import financial statements': 'আর্থিক বিবরণী ইমপোর্ট করুন',
  'Annual & quarterly reports, bank and MFI accounts, ERP and Excel exports. Files never leave this computer.': 'বার্ষিক ও ত্রৈমাসিক প্রতিবেদন, ব্যাংক ও এমএফআই হিসাব, ইআরপি ও এক্সেল এক্সপোর্ট। ফাইল এই কম্পিউটারের বাইরে যায় না।',
  'Entity': 'ধরন', 'Auto-detect': 'স্বয়ংক্রিয়', 'Company': 'কোম্পানি', 'Bank / NBFI': 'ব্যাংক / এনবিএফআই', 'MFI': 'এমএফআই',
  'Drop statements here, or click to browse': 'এখানে বিবরণী ফাইল ছেড়ে দিন, অথবা ক্লিক করে বেছে নিন',
  'Select several reports of the same company to build a multi-year history.': 'বহু বছরের ইতিহাস তৈরি করতে একই কোম্পানির একাধিক প্রতিবেদন একসাথে বেছে নিন।',
  'The figures are found and mapped automatically. You review every number before it is used.': 'অঙ্কগুলো স্বয়ংক্রিয়ভাবে খুঁজে বসানো হয়। ব্যবহারের আগে প্রতিটি সংখ্যা আপনি যাচাই করবেন।',
  'Paste a statement': 'বিবরণী পেস্ট করুন', 'Paste statement text': 'বিবরণীর লেখা পেস্ট করুন', 'Try a sample': 'নমুনা দেখুন',
  'Copy rows from a PDF, web page (DSE, company site) or spreadsheet.': 'পিডিএফ, ওয়েবপেজ (ডিএসই, কোম্পানির সাইট) বা স্প্রেডশিট থেকে সারি কপি করুন।',
  'Fictional datasets to explore the analysis.': 'বিশ্লেষণ দেখার জন্য কাল্পনিক তথ্য।',
  'View analysis': 'বিশ্লেষণ দেখুন', 'Edit statements': 'বিবরণী সম্পাদনা', 'Swap periods': 'সময়কাল অদলবদল', 'Add another year': 'আরেক বছর যোগ করুন',
  'Entity type': 'প্রতিষ্ঠানের ধরন', 'Figures are in': 'অঙ্কের একক', 'Current period': 'চলতি সময়কাল', 'Prior period': 'পূর্ববর্তী সময়কাল',
  'Mapped line items': 'মিলানো হিসাব খাত', 'Lines not used': 'ব্যবহৃত হয়নি এমন লাইন', 'Assign to…': 'নির্ধারণ করুন…',
  'Run OCR': 'ওসিআর চালান', 'Scanned pages found': 'স্ক্যান করা পৃষ্ঠা পাওয়া গেছে', 'Pages to read': 'যে পৃষ্ঠাগুলো পড়া হবে', 'Include Bangla text': 'বাংলা লেখাও পড়ুন', 'Stop': 'থামান',
  'Halnagad field': 'হালনাগাদ খাত', 'Found as': 'যেভাবে পাওয়া গেছে', 'Import another': 'আরেকটি ইমপোর্ট', 'Paste text instead': 'লেখা পেস্ট করুন',
  'Cancel': 'বাতিল', 'Open': 'খুলুন', 'Analyze text': 'লেখা বিশ্লেষণ', 'Password required': 'পাসওয়ার্ড প্রয়োজন',
  'line items mapped': 'টি হিসাব খাত মিলেছে',
  // statements
  'Line item': 'হিসাব খাত', 'Source': 'উৎস', 'calculated': 'হিসাবকৃত', 'Industry': 'শিল্প খাত', 'Currency': 'মুদ্রা', 'Units': 'একক',
  'Period length': 'সময়কালের দৈর্ঘ্য', 'Sector': 'খাত', 'Balances': 'মিলেছে', 'Doesn’t balance': 'মিলছে না',
  'Type or correct any figure. Brackets, commas and lakh grouping are accepted. Ratios update instantly.': 'যেকোনো অঙ্ক লিখুন বা সংশোধন করুন। বন্ধনী, কমা ও লাখ-ভিত্তিক গ্রুপিং চলবে। অনুপাত সঙ্গে সঙ্গে হালনাগাদ হয়।',
  'Gross profit': 'মোট মুনাফা', 'Operating profit (EBIT)': 'পরিচালন মুনাফা (ইবিআইটি)', 'Profit before tax (calculated)': 'কর-পূর্ব মুনাফা (হিসাবকৃত)',
  'Net profit used in ratios': 'অনুপাতে ব্যবহৃত নিট মুনাফা', 'Net interest income': 'নিট সুদ আয়', 'Operating profit before provision': 'সঞ্চিতি-পূর্ব পরিচালন মুনাফা',
  'Total current assets': 'মোট চলতি সম্পদ', 'Total current liabilities': 'মোট চলতি দায়', 'Total assets': 'মোট সম্পদ', 'Total liabilities': 'মোট দায়',
  'Assets − (liabilities + equity)': 'সম্পদ − (দায় + ইকুইটি)',
  // dashboard
  'Ratio analysis': 'অনুপাত বিশ্লেষণ', 'Financial health': 'আর্থিক স্বাস্থ্য', 'DuPont ROE breakdown': 'ডুপন্ট আরওই বিশ্লেষণ', 'Data checks': 'তথ্য যাচাই',
  'Revenue': 'রাজস্ব', 'Total operating income': 'মোট পরিচালন আয়', 'Net profit': 'নিট মুনাফা', 'Free cash flow': 'মুক্ত নগদ প্রবাহ', 'Return on equity': 'ইকুইটির উপর রিটার্ন',
  'NPL ratio': 'খেলাপি ঋণের হার', 'Self-sufficiency (OSS)': 'স্বয়ংসম্পূর্ণতা (ওএসএস)', 'Ratio': 'অনুপাত', 'Change': 'পরিবর্তন', 'Health': 'অবস্থা', 'Benchmark': 'মানদণ্ড',
  'healthy': 'ভালো', 'watch': 'নজরে', 'risk': 'ঝুঁকি', 'as reported': 'প্রতিবেদিত', 'YoY': 'বার্ষিক', 'Only watch & risk': 'শুধু নজরে ও ঝুঁকি', 'All categories': 'সব বিভাগ',
  'Net margin': 'নিট মার্জিন', 'Asset turnover': 'সম্পদ আবর্তন', 'Equity multiplier': 'ইকুইটি গুণক', 'Benchmarks': 'মানদণ্ড', 'General': 'সাধারণ',
  'Sector (indicative)': 'খাত (নির্দেশক)', 'Peer median': 'সমকক্ষ মধ্যমা', 'No figures yet': 'এখনো কোনো অঙ্ক নেই', 'Import statements': 'বিবরণী ইমপোর্ট করুন',
  'Statements look internally consistent.': 'বিবরণী অভ্যন্তরীণভাবে সামঞ্জস্যপূর্ণ।',
  'Hover a ratio for its formula and what it means.': 'সূত্র ও অর্থ দেখতে অনুপাতের উপর কার্সর রাখুন।',
  'Score = share of rated ratios meeting benchmarks (watch counts half).': 'স্কোর = মানদণ্ড পূরণকারী অনুপাতের অংশ (নজরে অর্ধেক ধরা হয়)।',
  'CAMELS-style rating': 'ক্যামেলস-ধাঁচের রেটিং', 'MRA compliance': 'এমআরএ পরিপালন', 'Beneish M-score': 'বেনিশ এম-স্কোর',
  'Indicative only, not Bangladesh Bank’s supervisory rating.': 'শুধু নির্দেশক, বাংলাদেশ ব্যাংকের তত্ত্বাবধায়ক রেটিং নয়।',
  'Earnings-manipulation screen (warning sign, not proof)': 'আয় কারসাজি যাচাই (সতর্ক সংকেত, প্রমাণ নয়)',
  'Unlikely manipulator': 'কারসাজির সম্ভাবনা কম', 'Grey zone': 'অনিশ্চিত অঞ্চল', 'Likely manipulator': 'কারসাজির সম্ভাবনা বেশি',
  'Composite': 'সমন্বিত', 'Not assessed': 'মূল্যায়িত নয়', 'pass': 'উত্তীর্ণ', 'fail': 'অনুত্তীর্ণ', 'n/a': 'প্রযোজ্য নয়',
  'MRA rule': 'এমআরএ বিধি', 'Best practice': 'উত্তম চর্চা',
  // charts & trends & compare & valuation
  'Scale & earnings': 'আকার ও আয়', 'Income & costs': 'আয় ও ব্যয়', 'Key ratios': 'প্রধান অনুপাত', 'What the assets are': 'সম্পদের গঠন', 'How they are funded': 'তহবিলের উৎস',
  'Share of total, each period': 'প্রতি সময়কালে মোটের অংশ', 'Percentages, current vs prior': 'শতাংশ, চলতি বনাম পূর্ববর্তী',
  'Multi-year trends': 'বহু বছরের প্রবণতা', 'Years': 'বছর', 'Ratio to chart': 'চার্টের অনুপাত', 'Revenue & profit': 'রাজস্ব ও মুনাফা', 'CAGR': 'চক্রবৃদ্ধি প্রবৃদ্ধি (সিএজিআর)',
  'Only two years so far': 'এখন পর্যন্ত মাত্র দুই বছর', 'Add a year from another report': 'অন্য প্রতিবেদন থেকে বছর যোগ করুন',
  'Peer comparison': 'সমকক্ষ তুলনা', 'Choose peers': 'সমকক্ষ বাছাই', 'Median': 'মধ্যমা', 'Best': 'সেরা', 'Weakest': 'দুর্বলতম', 'This company': 'এই প্রতিষ্ঠান',
  'Save a few companies of the same type to compare them here.': 'এখানে তুলনার জন্য একই ধরনের কয়েকটি প্রতিষ্ঠান সংরক্ষণ করুন।',
  'Discounted cash flow (equity)': 'বাট্টাকৃত নগদ প্রবাহ (ইকুইটি)', 'Justified price-to-book': 'যৌক্তিক মূল্য-বই মূল্য অনুপাত',
  'Base cash flow (OCF − CapEx)': 'ভিত্তি নগদ প্রবাহ (ওসিএফ − মূলধনী ব্যয়)', 'Growth, years 1–5': 'প্রবৃদ্ধি, ১–৫ বছর', 'Terminal growth': 'দীর্ঘমেয়াদি প্রবৃদ্ধি',
  'Cost of equity': 'ইকুইটির ব্যয়', 'Shares outstanding': 'বকেয়া শেয়ার', 'Market price': 'বাজারমূল্য', 'Equity value': 'ইকুইটি মূল্য', 'Value per share': 'শেয়ারপ্রতি মূল্য',
  'Upside': 'সম্ভাব্য লাভ', 'Downside': 'সম্ভাব্য ক্ষতি', 'Terminal value share': 'চূড়ান্ত মূল্যের অংশ', 'Sensitivity: value per share': 'সংবেদনশীলতা: শেয়ারপ্রতি মূল্য',
  'Return on equity (ROE)': 'ইকুইটির উপর রিটার্ন (আরওই)', 'Justified P/B': 'যৌক্তিক পি/বি', 'NAV per share': 'শেয়ারপ্রতি নিট সম্পদ',
  'Capital adequacy': 'মূলধন পর্যাপ্ততা', 'Asset quality': 'সম্পদের মান', 'Management (efficiency proxy)': 'ব্যবস্থাপনা (দক্ষতার প্রক্সি)', 'Earnings': 'আয়',
  'Liquidity': 'তারল্য', 'Sensitivity to market risk': 'বাজার ঝুঁকির প্রতি সংবেদনশীলতা', 'Strong': 'শক্তিশালী', 'Satisfactory': 'সন্তোষজনক', 'Fair': 'মোটামুটি',
  'Marginal': 'প্রান্তিক', 'Unsatisfactory': 'অসন্তোষজনক', 'Not enough data': 'পর্যাপ্ত তথ্য নেই', '1 = strongest · 5 = weakest': '১ = সবচেয়ে শক্তিশালী · ৫ = সবচেয়ে দুর্বল',
  'Service charge within 24% cap': 'সার্ভিস চার্জ ২৪% সীমার মধ্যে', 'Liquidity reserve on members’ savings': 'সদস্যদের সঞ্চয়ের বিপরীতে তারল্য সংরক্ষণ',
  'Operationally self-sufficient': 'পরিচালনগতভাবে স্বয়ংসম্পূর্ণ', 'Portfolio quality': 'পোর্টফোলিওর মান', 'Loan loss reserve covers overdue loans': 'ঋণ সঞ্চিতি মেয়াদোত্তীর্ণ ঋণ আচ্ছাদন করে',
  'Update ready': 'আপডেট প্রস্তুত', 'Close Halnagad and open it again to use it.': 'ব্যবহার করতে হালনাগাদ বন্ধ করে আবার খুলুন।',
  // stress test
  'Stress test': 'চাপ পরীক্ষা',
  'Your saved figures are never changed.': 'আপনার সংরক্ষিত অঙ্ক কখনো বদলায় না।',
  'Mild': 'মৃদু',
  'Moderate': 'মাঝারি',
  'Severe': 'তীব্র',
  'Custom': 'নিজস্ব',
  'Reset': 'রিসেট',
  'What goes wrong?': 'কী খারাপ হতে পারে?',
  'Move a slider. Everything updates as you drag.': 'স্লাইডার সরান। সঙ্গে সঙ্গে সব হালনাগাদ হবে।',
  'Import statements or open a saved company to stress test it.': 'চাপ পরীক্ষা করতে বিবরণী ইমপোর্ট করুন বা সংরক্ষিত প্রতিষ্ঠান খুলুন।',
  'pp': 'শতাংশ পয়েন্ট',
  'days': 'দিন',
  'was': 'আগে ছিল',
  'over': 'এর বেশি:',
  'Now': 'এখন',
  'Under stress': 'চাপের মধ্যে',
  'Profit turns into a loss.': 'মুনাফা লোকসানে পরিণত হয়।',
  'The loss gets deeper.': 'লোকসান আরও বাড়ে।',
  'It stays profitable.': 'প্রতিষ্ঠানটি লাভজনক থাকে।',
  'Losses wipe out all of its equity.': 'লোকসানে সম্পূর্ণ ইকুইটি শেষ হয়ে যায়।',
  'Cash runs out. It must borrow': 'নগদ শেষ হয়ে যায়। ঋণ নিতে হবে',
  'It can pay from its own cash and investments.': 'নিজস্ব নগদ ও বিনিয়োগ থেকেই পরিশোধ করতে পারে।',
  'No shock applied. Pick a scenario or move a slider.': 'কোনো চাপ দেওয়া হয়নি। একটি পরিস্থিতি বাছুন বা স্লাইডার সরান।',
  'How much can it take?': 'কতটা চাপ সইতে পারে?',
  'The size of each shock, on its own, that breaks a limit. The sliders do not affect this, except the provision rate.': 'প্রতিটি চাপ এককভাবে কত বড় হলে সীমা ভাঙে। সঞ্চিতির হার ছাড়া অন্য স্লাইডার এতে প্রভাব ফেলে না।',
  'Makes a loss': 'লোকসান হয়',
  'CRAR falls below 10%': 'সিআরএআর ১০%-এর নিচে নামে',
  'OSS falls below 100%': 'ওএসএস ১০০%-এর নিচে নামে',
  'Already there': 'ইতিমধ্যে ভেঙেছে',
  'All ratios': 'সব অনুপাত',
  'Ratios that get a worse rating': 'যেসব অনুপাতের অবস্থা খারাপ হয়',
  'Show only worse ratings': 'শুধু খারাপ হওয়াগুলো',
  'Show all ratios': 'সব অনুপাত দেখুন',
  'No rating gets worse in this scenario.': 'এই পরিস্থিতিতে কোনো অনুপাতের অবস্থা খারাপ হয় না।',
  'Sales fall by': 'বিক্রি কমে',
  'Cost of sales falls with volume; operating expenses stay fixed.': 'বিক্রির সঙ্গে বিক্রয় ব্যয়ও কমে; পরিচালন ব্যয় একই থাকে।',
  'Input costs rise by': 'উপকরণ ব্যয় বাড়ে',
  'Raw materials, energy or a weaker taka, not passed on to customers.': 'কাঁচামাল, জ্বালানি বা টাকার অবমূল্যায়ন, যা ক্রেতার ওপর চাপানো যায় না।',
  'Loan rates rise by': 'ঋণের সুদহার বাড়ে',
  'Applied to all borrowings for the period.': 'সময়কালের সব ঋণের ওপর প্রযোজ্য।',
  'Customers pay later by': 'ক্রেতারা দেরিতে পরিশোধ করে',
  'Extra days of sales tied up in receivables, paid for with cash.': 'অতিরিক্ত যত দিনের বিক্রি পাওনায় আটকে থাকে, তা নগদ থেকে মেটানো হয়।',
  'Good loans turning bad': 'ভালো ঋণ খেলাপি হয়',
  'Share of total loans newly classified. They stop earning interest.': 'মোট ঋণের যে অংশ নতুন করে শ্রেণিকৃত হয়। এগুলো থেকে আর সুদ আসে না।',
  'Funding cost rises by': 'তহবিল ব্যয় বাড়ে',
  'On all deposits and borrowings, not passed on to borrowers.': 'সব আমানত ও ঋণের ওপর, যা ঋণগ্রহীতার ওপর চাপানো হয় না।',
  'Deposits withdrawn': 'আমানত উত্তোলন',
  'Paid from cash, then investments, then new borrowing.': 'প্রথমে নগদ, তারপর বিনিয়োগ, তারপর নতুন ঋণ থেকে পরিশোধ।',
  'Provision on new bad loans': 'নতুন খেলাপি ঋণে সঞ্চিতি',
  'Share of each newly bad loan charged to profit.': 'নতুন খেলাপি ঋণের যে অংশ মুনাফা থেকে কাটা হয়।',
  'Loans becoming overdue': 'ঋণ মেয়াদোত্তীর্ণ হয়',
  'Share of the portfolio newly overdue. They stop earning service charge.': 'পোর্টফোলিওর যে অংশ নতুন করে মেয়াদোত্তীর্ণ হয়। এগুলো থেকে আর সার্ভিস চার্জ আসে না।',
  'Service charge cut by': 'সার্ভিস চার্জ কমে',
  'For example, a lower regulatory cap.': 'যেমন, নিয়ন্ত্রক সংস্থা সীমা কমালে।',
  'On all savings and borrowings.': 'সব সঞ্চয় ও ঋণের ওপর।',
  'Savings withdrawn': 'সঞ্চয় উত্তোলন',
  'Provision on new overdue loans': 'নতুন মেয়াদোত্তীর্ণ ঋণে সঞ্চিতি',
  'Share of each newly overdue loan charged to surplus.': 'নতুন মেয়াদোত্তীর্ণ ঋণের যে অংশ উদ্বৃত্ত থেকে কাটা হয়।',
  'Simplified one-period model. Losses reduce equity and cash, tax falls with profit, and risk-weighted assets stay the same. The scenarios are illustrative, not official Bangladesh Bank or MRA stress tests.': 'এক সময়কালের সরলীকৃত মডেল। লোকসানে ইকুইটি ও নগদ কমে, মুনাফার সঙ্গে কর কমে, আর ঝুঁকিভারিত সম্পদ একই থাকে। পরিস্থিতিগুলো উদাহরণমাত্র, বাংলাদেশ ব্যাংক বা এমআরএ-র আনুষ্ঠানিক চাপ পরীক্ষা নয়।',
  // report
  'Print / Save as PDF': 'প্রিন্ট / পিডিএফ', 'Executive financial brief': 'নির্বাহী আর্থিক সারসংক্ষেপ', 'Save current': 'বর্তমানটি সংরক্ষণ',
  'Export case file': 'কেস ফাইল এক্সপোর্ট', 'Open case file': 'কেস ফাইল খুলুন', 'Nothing saved yet': 'এখনো কিছু সংরক্ষিত নেই',
  'Executive brief generated from the current figures.': 'বর্তমান অঙ্ক থেকে তৈরি নির্বাহী সারসংক্ষেপ।',
  'Saved on this computer. Export a case file (.json) to share it or move it to another PC.': 'এই কম্পিউটারে সংরক্ষিত। শেয়ার বা অন্য পিসিতে নিতে কেস ফাইল (.json) এক্সপোর্ট করুন।',
};

const STATUS_BN: Record<Status, string> = { Healthy: 'ভালো', Watch: 'নজরে রাখুন', Risk: 'ঝুঁকি', Info: 'তথ্য', 'N/A': 'প্রযোজ্য নয়' };
const CAT_BN: Record<Category, string> = {
  Profitability: 'লাভজনকতা', Liquidity: 'তারল্য', Solvency: 'স্বচ্ছলতা', Efficiency: 'দক্ষতা', 'Cash flow': 'নগদ প্রবাহ', Growth: 'প্রবৃদ্ধি',
  'Asset quality': 'সম্পদের মান', Capital: 'মূলধন', Funding: 'তহবিল', Sustainability: 'টেকসইতা', 'Per share': 'শেয়ারপ্রতি', Distress: 'আর্থিক সংকট ঝুঁকি',
};
const ENTITY_BN: Record<EntityType, string> = { corporate: 'কোম্পানি / তালিকাভুক্ত প্রতিষ্ঠান', bank: 'ব্যাংক / আর্থিক প্রতিষ্ঠান', mfi: 'ক্ষুদ্রঋণ প্রতিষ্ঠান (এমএফআই / এনজিও)' };
const STATEMENT_BN: Record<Statement, string> = { IS: 'আয় বিবরণী', BS: 'আর্থিক অবস্থার বিবরণী', CF: 'নগদ প্রবাহ বিবরণী', REG: 'ঋণমান ও মূলধন', MKT: 'বাজার তথ্য' };
const RATIO_BN: Record<string, string> = {
  gm: 'মোট মুনাফার হার', om: 'পরিচালন মুনাফার হার', ebitdam: 'ইবিআইটিডিএ মার্জিন', nm: 'নিট মুনাফার হার', roa: 'সম্পদের উপর রিটার্ন (আরওএ)', roe: 'ইকুইটির উপর রিটার্ন (আরওই)',
  cr: 'চলতি অনুপাত', qr: 'তাৎক্ষণিক অনুপাত', cashr: 'নগদ অনুপাত', nwc: 'নিট চলতি মূলধন', de: 'ঋণ-ইকুইটি অনুপাত', da: 'দায়-সম্পদ অনুপাত', ic: 'সুদ পরিশোধ সক্ষমতা',
  debtebitda: 'ঋণ / ইবিআইটিডিএ', at: 'সম্পদ আবর্তন', it: 'মজুত আবর্তন', dio: 'মজুত ধারণের দিন', dso: 'প্রাপ্য আদায়ের দিন', dpo: 'প্রদেয় পরিশোধের দিন', ccc: 'নগদ রূপান্তর চক্র',
  fcf: 'মুক্ত নগদ প্রবাহ', conv: 'নগদ রূপান্তর (ওসিএফ / মুনাফা)', capexcov: 'মূলধনী ব্যয় আচ্ছাদন', revg: 'রাজস্ব প্রবৃদ্ধি', npg: 'নিট মুনাফা প্রবৃদ্ধি',
  altman: 'অল্টম্যান জেড″-স্কোর', piotroski: 'পিওট্রোস্কি এফ-স্কোর', beneish: 'বেনিশ এম-স্কোর', eps: 'শেয়ারপ্রতি আয় (ইপিএস)', navps: 'শেয়ারপ্রতি নিট সম্পদ মূল্য (এনএভিপিএস)',
  nocfps: 'শেয়ারপ্রতি নিট পরিচালন নগদ প্রবাহ (এনওসিএফপিএস)', pe: 'মূল্য-আয় অনুপাত (পি/ই)', pb: 'মূল্য-বই মূল্য অনুপাত (পি/বি)', nim: 'নিট সুদ মার্জিন (এনআইএম)',
  yield: 'আয়বহ সম্পদে প্রাপ্তি', cof: 'তহবিল ব্যয়', cti: 'ব্যয়-আয় অনুপাত', nonii: 'সুদ-বহির্ভূত আয়ের অংশ', npl: 'শ্রেণিকৃত ঋণের হার (এনপিএল)', cov: 'সঞ্চিতি আচ্ছাদন',
  credit: 'ঋণ ব্যয়', crar: 'মূলধন পর্যাপ্ততা (সিআরএআর)', eqa: 'ইকুইটি-সম্পদ অনুপাত', adr: 'অগ্রিম-আমানত অনুপাত (এডিআর)', liq: 'আমানতের বিপরীতে তরল সম্পদ',
  depg: 'আমানত প্রবৃদ্ধি', loang: 'ঋণ প্রবৃদ্ধি', oss: 'পরিচালন স্বয়ংসম্পূর্ণতা (ওএসএস)', py: 'পোর্টফোলিও প্রাপ্তি', par: 'মেয়াদোত্তীর্ণ / ঝুঁকিপূর্ণ পোর্টফোলিও',
  llr: 'ঋণ ক্ষতি সঞ্চিতির হার', riskcov: 'ঝুঁকি আচ্ছাদন', oer: 'পরিচালন ব্যয়ের হার', s2l: 'সঞ্চয়-ঋণ অনুপাত', dte: 'ঋণ-ইকুইটি অনুপাত',
};
const FIELD_BN: Partial<Record<FieldKey, string | Partial<Record<EntityType | 'default', string>>>> = {
  revenue: 'রাজস্ব / বিক্রয় (নিট)', cogs: 'বিক্রীত পণ্যের ব্যয়',
  interestIncome: { default: 'সুদ আয়', bank: 'ঋণ ও বিনিয়োগে সুদ / মুনাফা আয়', mfi: 'ঋণের সার্ভিস চার্জ / সুদ আয়' },
  interestExpense: { default: 'আর্থিক ব্যয় (সুদ ব্যয়)', bank: 'আমানত ও ধারে প্রদত্ত সুদ / মুনাফা', mfi: 'সঞ্চয় ও ধারের সুদ (আর্থিক ব্যয়)' },
  nonInterestIncome: 'সুদ-বহির্ভূত আয় (বিনিয়োগ, কমিশন, বিনিময়, ফি)', opex: { default: 'পরিচালন ব্যয় (প্রশাসনিক + বিক্রয় ও বিতরণ)', bank: 'মোট পরিচালন ব্যয়', mfi: 'পরিচালন ব্যয় (বেতন, ভাড়া, প্রশাসন)' },
  da: 'অবচয় ও পরিশোধ (ব্যয়ের অন্তর্ভুক্ত)', loanLossProvision: 'ঋণ ক্ষতির সঞ্চিতি (চার্জ)', otherIncome: 'অন্যান্য / অ-পরিচালন আয়', otherExpenses: 'অন্যান্য ব্যয় (ডব্লিউপিপিএফ ইত্যাদি)',
  tax: 'আয়কর ব্যয় (চলতি + বিলম্বিত)', netProfitReported: { default: 'কর-পরবর্তী নিট মুনাফা (প্রতিবেদিত)', mfi: 'বছরের উদ্বৃত্ত (প্রতিবেদিত)' },
  cash: { default: 'নগদ ও নগদ সমতুল্য', bank: 'নগদ, বাংলাদেশ ব্যাংক ও অন্যান্য ব্যাংকে জমা, কলমানি', mfi: 'হাতে ও ব্যাংকে নগদ' },
  receivables: 'বাণিজ্যিক প্রাপ্য', inventory: 'মজুত পণ্য', otherCurrentAssets: 'অন্যান্য চলতি সম্পদ (অগ্রিম, জমা, পূর্বপ্রদত্ত, এফডিআর)', investments: 'বিনিয়োগ',
  loans: { default: 'ঋণ ও অগ্রিম', mfi: 'সদস্যদের ঋণ (বকেয়া পোর্টফোলিও)' }, nonCurrentAssets: { default: 'অ-চলতি সম্পদ', bank: 'স্থায়ী, অন্যান্য ও অ-ব্যাংকিং সম্পদ', mfi: 'স্থায়ী ও অন্যান্য সম্পদ' },
  ppe: 'যার মধ্যে: সম্পত্তি, প্ল্যান্ট ও যন্ত্রপাতি (নিট)', totalCurrentAssetsR: 'মোট চলতি সম্পদ (প্রতিবেদিত)', totalAssetsR: 'মোট সম্পদ (প্রতিবেদিত)',
  payables: 'বাণিজ্যিক প্রদেয়', shortTermDebt: { default: 'স্বল্পমেয়াদি ঋণ (দীর্ঘমেয়াদি ঋণের চলতি অংশসহ)', bank: 'অন্যান্য ব্যাংক, আর্থিক প্রতিষ্ঠান ও বাংলাদেশ ব্যাংক থেকে ধার' },
  otherCurrentLiabilities: { default: 'অন্যান্য চলতি দায় (বকেয়া খরচ, প্রদেয় কর, ডব্লিউপিপিএফ, লভ্যাংশ)', bank: 'অন্যান্য দায়', mfi: 'অন্যান্য দায়' },
  deposits: { default: 'আমানত', bank: 'আমানত ও অন্যান্য হিসাব', mfi: 'সদস্যদের সঞ্চয় আমানত' },
  longTermDebt: { default: 'দীর্ঘমেয়াদি ঋণ (মেয়াদি ঋণ, লিজ, বন্ড)', bank: 'অধস্তন ঋণ / বন্ড', mfi: 'ধার (পিকেএসএফ, ব্যাংক, অন্যান্য)' },
  otherNonCurrentLiabilities: 'অন্যান্য অ-চলতি দায় (বিলম্বিত কর, সঞ্চিতি)', totalCurrentLiabilitiesR: 'মোট চলতি দায় (প্রতিবেদিত)', totalLiabilitiesR: 'মোট দায় (প্রতিবেদিত)',
  equity: { default: 'মোট শেয়ারহোল্ডারদের ইকুইটি', mfi: 'মূলধন তহবিল / মোট ইকুইটি' }, retainedEarnings: { default: 'সংরক্ষিত আয়', mfi: 'ক্রমপুঞ্জিত উদ্বৃত্ত' },
  npl: { default: 'শ্রেণিকৃত / খেলাপি ঋণ', mfi: 'মেয়াদোত্তীর্ণ ঋণ / ঝুঁকিপূর্ণ পোর্টফোলিও' }, loanLossReserve: 'রক্ষিত ঋণ সঞ্চিতি (স্থিতি)',
  regulatoryCapital: 'মোট নিয়ন্ত্রক মূলধন', rwa: 'মোট ঝুঁকি-ভারিত সম্পদ', crarReported: 'সিআরএআর, প্রতিবেদিত (%)',
  ocf: 'পরিচালন কার্যক্রম থেকে নিট নগদ প্রবাহ', capex: 'মূলধনী ব্যয় (স্থায়ী ও অস্পৃশ্য সম্পদ ক্রয়)', sharesOutstanding: 'বকেয়া শেয়ার সংখ্যা', sharePrice: 'শেয়ারের বাজারমূল্য (ঐচ্ছিক)',
};

interface Settings {
  lang: Lang;
  setLang: (l: Lang) => void;
  benchMode: BenchMode;
  setBenchMode: (m: BenchMode) => void;
}
const Ctx = createContext<Settings>({ lang: 'en', setLang: () => {}, benchMode: 'general', setBenchMode: () => {} });

const read = <T extends string>(k: string, d: T): T => { try { return (localStorage.getItem(k) as T) || d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangS] = useState<Lang>(() => read('halnagad.lang', 'en'));
  const [benchMode, setBenchS] = useState<BenchMode>(() => read('halnagad.bench', 'general'));
  useEffect(() => { document.documentElement.lang = lang === 'bn' ? 'bn' : 'en'; }, [lang]);
  const setLang = useCallback((l: Lang) => { setLangS(l); write('halnagad.lang', l); }, []);
  const setBenchMode = useCallback((m: BenchMode) => { setBenchS(m); write('halnagad.bench', m); }, []);
  const v = useMemo(() => ({ lang, setLang, benchMode, setBenchMode }), [lang, setLang, benchMode, setBenchMode]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useSettings() { return useContext(Ctx); }

export function useT() {
  const { lang } = useContext(Ctx);
  return useMemo(() => {
    const bn = lang === 'bn';
    const t = (s: string) => (bn && BN[s]) || s;
    const field = (k: FieldKey, e: EntityType) => {
      if (!bn) return fieldLabel(k, e);
      const x = FIELD_BN[k];
      if (!x) return fieldLabel(k, e);
      return typeof x === 'string' ? x : x[e] || x.default || fieldLabel(k, e);
    };
    const ratio = (r: Pick<Ratio, 'id' | 'name'>) => (bn ? (r.id === 'adr' && /IDR/.test(r.name) ? 'বিনিয়োগ-আমানত অনুপাত (আইডিআর)' : RATIO_BN[r.id]) || r.name : r.name);
    const status = (s: Status) => (bn ? STATUS_BN[s] : s);
    const cat = (c: Category) => (bn ? CAT_BN[c] : c);
    const entity = (e: EntityType) => (bn ? ENTITY_BN[e] : ENTITY_LABEL[e]);
    const statement = (s: Statement) => (bn ? STATEMENT_BN[s] : STATEMENT_LABEL[s]);
    return { t, field, ratio, status, cat, entity, statement, lang };
  }, [lang]);
}
