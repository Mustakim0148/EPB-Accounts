import * as XLSX from 'xlsx';
import { LedgerDataset, LedgerSheet, SubscriberProfile } from '../types/gpf';

export const CURRENT_PARSER_VERSION = 4;

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
}

function normalizeHeader(header: string): string {
  return toAsciiDigits(header)
    .toLowerCase()
    .replace(/[_/\\.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasNumericContent(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = toAsciiDigits(value).trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'nil' || trimmed.toLowerCase() === 'n/a') {
    return false;
  }
  return /\d/.test(trimmed) && !/[^\d.,\s()\-+]/.test(trimmed);
}

function parseNumericValue(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value !== 'string') {
    return 0;
  }
  const trimmed = toAsciiDigits(value).trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'nil' || trimmed.toLowerCase() === 'n/a') {
    return 0;
  }
  const isParenNegative = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed.replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return isParenNegative ? -Math.abs(parsed) : parsed;
}

function findMatchingHeader(headers: string[], candidates: string[], exactOnly = false): string | undefined {
  const normalizedMap = headers.map((raw) => ({
    raw,
    norm: normalizeHeader(raw),
  }));

  for (const candidate of candidates) {
    const exact = normalizedMap.find((item) => item.norm === candidate);
    if (exact) {
      return exact.raw;
    }
  }

  if (exactOnly) {
    return undefined;
  }

  for (const candidate of candidates) {
    const partial = normalizedMap.find((item) => item.norm.includes(candidate));
    if (partial) {
      return partial.raw;
    }
  }

  return undefined;
}

function findAllMatchingHeaders(headers: string[], candidate: string): string[] {
  return headers.filter((raw) => normalizeHeader(raw).includes(candidate));
}

function formatCellValue(cell: unknown): string | number {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date) {
    return cell.toISOString().split('T')[0];
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : '';
  }
  return String(cell).trim();
}

function extractVolumeMarker(cells: unknown[]): string | null {
  for (const cell of cells) {
    const text = String(cell ?? '').trim();
    if (!text) continue;
    const lower = text.toLowerCase();
    if (
      (text.includes('ভলিউম') || /\bvol(?:ume)?\b/i.test(lower)) &&
      !text.includes('স্থানান্তর') &&
      !text.includes('জনাব') &&
      !text.includes('বেগম') &&
      text.length <= 45
    ) {
      return text;
    }
  }
  return null;
}

function extractYearRangeFromText(text: string): string | undefined {
  const ascii = toAsciiDigits(text);
  // Match 4-digit or 2-digit fiscal year ranges like 2024-2025, 2024-25, 24-25, 24/25
  const regex = /(?<![\d.])(20\d{2}|\d{2})\s*[-–/]\s*(20\d{2}|\d{2})(?![\d.])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(ascii)) !== null) {
    const rawStart = match[1];
    const rawEnd = match[2];
    const startTwo = rawStart.length === 4 ? Number.parseInt(rawStart.slice(2), 10) : Number.parseInt(rawStart, 10);
    const endTwo = rawEnd.length === 4 ? Number.parseInt(rawEnd.slice(2), 10) : Number.parseInt(rawEnd, 10);

    // Validate consecutive fiscal years (e.g. 23-24, 24-25, 25-26) in reasonable 2000-2049 range
    if (
      Number.isFinite(startTwo) &&
      Number.isFinite(endTwo) &&
      startTwo >= 5 &&
      startTwo <= 45 &&
      endTwo === (startTwo + 1) % 100
    ) {
      const fullStart = rawStart.length === 4 ? rawStart : `20${rawStart.padStart(2, '0')}`;
      const shortEnd = rawEnd.length === 4 ? rawEnd.slice(2) : rawEnd.padStart(2, '0');
      return `${fullStart}-${shortEnd}`;
    }
  }
  return undefined;
}

function getPreviousFyLabel(fy: string): string | undefined {
  const m = fy.match(/^20(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const start = Number.parseInt(m[1], 10);
  const end = Number.parseInt(m[2], 10);
  if (start <= 0) return undefined;
  return `20${String(start - 1).padStart(2, '0')}-${String(end - 1 < 0 ? 99 : end - 1).padStart(2, '0')}`;
}

function extractFinancialYearMarker(cells: unknown[]): string | null {
  for (const cell of cells) {
    const text = toAsciiDigits(String(cell ?? '').trim());
    if (!text) continue;
    if (
      text.includes('অর্থ বছর') ||
      text.toLowerCase().includes('year') ||
      text.toLowerCase().includes('fy')
    ) {
      const fy = extractYearRangeFromText(text);
      if (fy) return fy;
    }
  }
  return null;
}

function inferFinancialYearFromHeadersOrSheet(
  headers: string[],
  sheetName: string,
  detectedFy?: string
): string | undefined {
  // 1. Sheet tab name is the most authoritative signal (e.g., "24-25", "2024-25", "GPF 25-26")
  const fromSheet = extractYearRangeFromText(sheetName);
  if (fromSheet) return fromSheet;

  // 2. Explicit "অর্থ বছর ..." banner row inside the worksheet
  if (detectedFy) return detectedFy;

  // 3. Closing balance column (last সমাপনী/closing header) reflects current sheet's FY
  const closingHeaders = headers.filter((h) => {
    const lower = h.toLowerCase();
    return h.includes('সমাপনী') || h.includes('সমাপনি') || lower.includes('closing');
  });
  if (closingHeaders.length > 0) {
    const fromClosing = extractYearRangeFromText(closingHeaders[closingHeaders.length - 1]);
    if (fromClosing) return fromClosing;
  }

  // 4. Fallback: scan headers from right to left so closing year wins over previous opening year
  for (let i = headers.length - 1; i >= 0; i--) {
    const fy = extractYearRangeFromText(headers[i]);
    if (fy) return fy;
  }

  return undefined;
}

function isBannerOrHeaderText(text: string, nameHeaderNorm: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  const norm = normalizeHeader(trimmed);

  if (norm === nameHeaderNorm) return true;
  if (
    trimmed.includes('রপ্তানি উন্নয়ন ব্যুরো') ||
    trimmed.includes('রপ্তানি উন্নয়ন ব্যুরো') ||
    trimmed.includes('সাধারণ ভবিষ্য তহবিল') ||
    trimmed.startsWith('অর্থ বছর') ||
    trimmed.includes('কর্মকর্তা / কর্মচারী') ||
    trimmed.includes('কর্মকর্তা/কর্মচারী')
  ) {
    return true;
  }
  if (
    lower === 'total' ||
    lower === 'grand total' ||
    lower === 'sub total' ||
    trimmed === 'মোট' ||
    trimmed === 'সর্বমোট'
  ) {
    return true;
  }
  return false;
}

const MONTH_KEYWORDS = [
  'জুলাই',
  'আগস্ট',
  'আগষ্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
  'জানুয়ারি',
  'জানুয়ারি',
  'জানুয়ারী',
  'জানুয়ারী',
  'ফেব্রুয়ারি',
  'ফেব্রুয়ারি',
  'ফেব্রুয়ারী',
  'ফেব্রুয়ারী',
  'মার্চ',
  'এপ্রিল',
  'মে-',
  'মে ',
  'জুন',
  'july',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
];

function extractRateFromHeader(header: string): number | undefined {
  const ascii = toAsciiDigits(header);
  const match = ascii.match(/(\d+(?:\.\d+)?)\s*%/);
  if (match) {
    const val = Number.parseFloat(match[1]);
    return Number.isFinite(val) ? val : undefined;
  }
  return undefined;
}

function parseWorksheetRows(rows: unknown[][], sheetName: string): LedgerSheet | null {
  if (rows.length < 2) return null;

  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const rowText = rows[i].map((c) => String(c ?? '').trim()).join(' ').toLowerCase();
    if (
      rowText.includes('কর্মকর্তা') ||
      rowText.includes('কর্মচারী') ||
      rowText.includes('employee name') ||
      rowText.includes('subscriber name') ||
      (rowText.includes('নাম') && (rowText.includes('ক্রমিক') || rowText.includes('স্থিতি') || rowText.includes('মোট'))) ||
      (rowText.includes('name') &&
        (rowText.includes('volume') || rowText.includes('balance') || rowText.includes('account'))) ||
      rowText.includes('জুলাই') ||
      rowText.includes('july')
    ) {
      headerRowIndex = i;
      break;
    }
  }

  if (headerRowIndex === -1) {
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const nonEmptyCount = rows[i].filter((cell) => String(cell ?? '').trim() !== '').length;
      if (nonEmptyCount >= 3) {
        headerRowIndex = i;
        break;
      }
    }
  }

  if (headerRowIndex === -1) {
    return null;
  }

  let initialVolume = '';
  let detectedFy: string | undefined;
  for (let i = 0; i < headerRowIndex; i++) {
    const marker = extractVolumeMarker(rows[i]);
    if (marker) initialVolume = marker;
    const fy = extractFinancialYearMarker(rows[i]);
    if (fy) detectedFy = fy;
  }

  // Check if the immediate next row is a sub-header row (e.g. contains month names while parent row had merged category headers)
  let effectiveHeaderEndRow = headerRowIndex;
  const nextRow = rows[headerRowIndex + 1];
  if (nextRow) {
    const nextRowText = nextRow.map((c) => String(c ?? '').trim()).join(' ').toLowerCase();
    const isSubHeader =
      nextRowText.includes('জুলাই') ||
      nextRowText.includes('আগস্ট') ||
      nextRowText.includes('আগষ্ট') ||
      nextRowText.includes('july') ||
      nextRowText.includes('opening balance');
    if (isSubHeader) {
      effectiveHeaderEndRow = headerRowIndex + 1;
    }
  }

  const maxCols = Math.max(
    rows[headerRowIndex].length,
    effectiveHeaderEndRow > headerRowIndex ? rows[effectiveHeaderEndRow].length : 0,
    headerRowIndex > 0 ? rows[headerRowIndex - 1].length : 0
  );

  const isUsefulTopHeader = (txt: string): boolean => {
    if (!txt) return false;
    if (
      txt.includes('রপ্তানি উন্ন') ||
      txt.includes('সাধারণ ভবিষ্য তহবিল') ||
      txt.startsWith('অর্থ বছর') ||
      extractVolumeMarker([txt]) !== null
    ) {
      return false;
    }
    return true;
  };

  const rawHeaders = Array.from({ length: maxCols }, (_, idx) => {
    const topText = String(rows[headerRowIndex][idx] ?? '').trim();
    const subText =
      effectiveHeaderEndRow > headerRowIndex
        ? String(rows[effectiveHeaderEndRow][idx] ?? '').trim()
        : '';
    let merged = subText && topText && subText !== topText ? subText : subText || topText;
    if (!merged && headerRowIndex > 0) {
      const aboveText = String(rows[headerRowIndex - 1][idx] ?? '').trim();
      if (isUsefulTopHeader(aboveText)) {
        merged = aboveText;
      }
    }
    if (merged) return merged;
    return idx === 0 ? 'ক্রমিক নং' : `Column ${idx + 1}`;
  });

  const seenHeaders = new Map<string, number>();
  const headers = rawHeaders.map((header) => {
    const count = seenHeaders.get(header) ?? 0;
    seenHeaders.set(header, count + 1);
    return count === 0 ? header : `${header} (${count + 1})`;
  });

  const volumeCol = findMatchingHeader(headers, [
    'volume',
    'volume no',
    'volume number',
    'vol no',
    'vol',
    'ledger volume',
    'book volume',
    'ভলিউম',
    'ভলিউম নং',
  ]);

  const nameCol = findMatchingHeader(headers, [
    'কর্মকর্তা কর্মচারী',
    'কর্মকর্তা',
    'কর্মচারী',
    'নাম',
    'name',
    'employee name',
    'subscriber name',
    'officer name',
    'full name',
    'staff name',
    'subscriber',
  ]);

  const accountCol = findMatchingHeader(headers, [
    'id account no',
    'account no',
    'gpf account no',
    'gpf no',
    'account number',
    'id no',
    'employee id',
    'emp id',
    'হিসাব নং',
    'জিপিএফ নং',
    'আইডি',
    'id',
    'pin',
    'ক্রমিক নং',
  ]);

  const designationCol = findMatchingHeader(headers, [
    'designation',
    'পদবি',
    'পদবী',
    'post',
    'rank',
    'title',
    'position',
    'grade',
    'office',
    'department',
  ]);

  const closingBalanceCols = headers.filter(
    (h) => h.includes('সমাপনী স্থিতি') || h.includes('সমাপনি স্থিতি') || h.includes('সমাপনী')
  );
  const openingCol =
    findMatchingHeader(headers, [
      'opening balance',
      'opening bal',
      'open balance',
      'opening',
      'previous balance',
      'prev balance',
      'brought forward',
      'প্রারম্ভিক স্থিতি',
      'প্রারম্ভিক জের',
      'পূর্ববর্তী জের',
      'ob',
    ]) ?? (closingBalanceCols.length >= 2 ? closingBalanceCols[0] : undefined);

  const recordedClosingCol =
    findMatchingHeader(headers, ['closing balance', 'closing bal']) ??
    (closingBalanceCols.length >= 1 ? closingBalanceCols[closingBalanceCols.length - 1] : undefined);

  const monthlyCol = findMatchingHeader(headers, [
    'monthly deposit',
    'monthly subscription',
    'monthly contribution',
    'monthly deduction',
    'মাসিক জমা',
    'মাসিক চাঁদা',
    'deposit',
    'subscription',
    'monthly',
  ]);

  const monthColumns = headers.filter((h) => {
    const lower = toAsciiDigits(h).toLowerCase();
    return MONTH_KEYWORDS.some((kw) => lower.includes(kw));
  });

  const totalDepositCol = findMatchingHeader(headers, [
    'total deposit',
    'annual deposit',
    'yearly deposit',
    'মোট জমা',
    'মোট',
  ]);

  const interestCol = findMatchingHeader(headers, [
    'শতকরা',
    'সুদ',
    'মুনাফা',
    'interest',
  ]);

  const advanceCol = findMatchingHeader(headers, [
    'অগ্রীম মঞ্জুরি সমন্বয়',
    'অগ্রিম মঞ্জুরি সমন্বয়',
    'মঞ্জুরি সমন্বয়',
    'advance adjustment',
    'adjustment',
    'সমন্বয়',
  ]);

  const withdrawalCol = findMatchingHeader(headers, [
    'withdrawal loan',
    'withdrawal',
    'loan',
    'advance',
    'withdrawn',
    'non refundable',
    'refund',
    'উত্তোলন',
  ]);

  const dataRows = rows.slice(effectiveHeaderEndRow + 1);

  // Exclude non-GPF-statement sheets (such as letter templates "চিঠি" or check issue registers "চেক ইস্যু")
  const sheetLower = sheetName.toLowerCase();
  const isLikelyNonLedgerSheetName =
    sheetName.includes('চেক ইস্যু') ||
    sheetName.trim() === 'চিঠি' ||
    sheetLower.includes('cheque') ||
    sheetLower.includes('check issue');
  const hasGpfLedgerColumns =
    monthColumns.length > 0 ||
    Boolean(openingCol || recordedClosingCol || totalDepositCol || monthlyCol || interestCol);

  if (isLikelyNonLedgerSheetName || !hasGpfLedgerColumns) {
    return null;
  }

  // Fallback: if no explicit name header was matched, pick the column with the most text person names
  let resolvedNameCol = nameCol;
  if (!resolvedNameCol && dataRows.length > 0) {
    let bestCol: string | undefined;
    let bestScore = 0;
    headers.forEach((h, colIdx) => {
      let score = 0;
      for (let r = 0; r < Math.min(dataRows.length, 25); r++) {
        const val = String(dataRows[r]?.[colIdx] ?? '').trim();
        if (!val || hasNumericContent(val)) continue;
        if (val.includes('জনাব') || val.includes('বেগম') || val.length >= 5) {
          score += val.includes('জনাব') || val.includes('বেগম') ? 3 : 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCol = h;
      }
    });
    if (bestCol && bestScore >= 2) {
      resolvedNameCol = bestCol;
    }
  }

  if (!resolvedNameCol) {
    return null;
  }

  // Resolve blank trailing balance/interest/adjustment/withdrawal columns in standard 21-col GPF sheets (e.g. 2025-26)
  const resolvedFy = inferFinancialYearFromHeadersOrSheet(headers, sheetName, detectedFy);
  let effOpeningCol = openingCol;
  let effInterestCol = interestCol;
  let effAdvanceCol = advanceCol;
  let effWithdrawalCol = withdrawalCol;
  let effClosingCol = recordedClosingCol;
  let inferredRateFromData: number | undefined;

  const totalIdx = totalDepositCol ? headers.indexOf(totalDepositCol) : -1;
  if (
    monthColumns.length >= 6 &&
    totalIdx !== -1 &&
    !effOpeningCol &&
    !effClosingCol &&
    headers.length >= totalIdx + 7 &&
    /^Column \d+$/i.test(headers[totalIdx + 1])
  ) {
    const obHeader = headers[totalIdx + 1];
    const intHeader = headers[totalIdx + 2];
    const advHeader = headers[totalIdx + 3];
    const subHeader = headers[totalIdx + 4];
    const wdHeader = headers[totalIdx + 5];
    const cbHeader = headers[totalIdx + 6];

    // Infer interest rate from actual rows if header was blank
    const rateSamples: number[] = [];
    for (const r of dataRows) {
      const obVal = parseNumericValue(r[totalIdx + 1]);
      const intVal = parseNumericValue(r[totalIdx + 2]);
      if (obVal > 100 && intVal > 0) {
        const pct = Math.round((intVal / obVal) * 10000) / 100;
        if (pct > 1 && pct < 30) rateSamples.push(pct);
      }
      if (rateSamples.length >= 10) break;
    }
    if (rateSamples.length > 0) {
      inferredRateFromData = rateSamples[0];
    }

    const prevFyLabel = resolvedFy ? getPreviousFyLabel(resolvedFy) : undefined;
    headers[totalIdx + 1] = prevFyLabel ? `${prevFyLabel} অর্থ বছরের সমাপনী স্থিতি` : 'প্রারম্ভিক স্থিতি';
    headers[totalIdx + 2] = inferredRateFromData ? `শতকরা ${inferredRateFromData}%` : 'মুনাফা';
    headers[totalIdx + 3] = 'অগ্রীম মঞ্জুরি সমন্বয়';
    headers[totalIdx + 4] = 'মোট (2)';
    headers[totalIdx + 5] = 'উত্তোলন';
    headers[totalIdx + 6] = resolvedFy ? `${resolvedFy} অর্থ বছরের সমাপনী স্থিতি` : 'সমাপনী স্থিতি';

    effOpeningCol = headers[totalIdx + 1];
    effInterestCol = headers[totalIdx + 2];
    effAdvanceCol = headers[totalIdx + 3];
    effWithdrawalCol = headers[totalIdx + 5];
    effClosingCol = headers[totalIdx + 6];

    void obHeader;
    void intHeader;
    void advHeader;
    void subHeader;
    void wdHeader;
    void cbHeader;
  }

  const nameHeaderNorm = normalizeHeader(resolvedNameCol);
  const profiles: SubscriberProfile[] = [];
  let currentVolume = initialVolume || (volumeCol ? '' : sheetName || 'ভলিউম -১');

  dataRows.forEach((row, idx) => {
    const fy = extractFinancialYearMarker(row);
    if (fy && !detectedFy) detectedFy = fy;

    const marker = extractVolumeMarker(row);
    if (marker) {
      currentVolume = marker;
      return;
    }

    const rawFields: Record<string, string | number> = {};
    let hasAnyContent = false;

    headers.forEach((header, colIdx) => {
      const value = formatCellValue(row[colIdx]);
      rawFields[header] = value;
      if (value !== '') {
        hasAnyContent = true;
      }
    });

    if (!hasAnyContent) {
      return;
    }

    const nameRaw = String(rawFields[resolvedNameCol] ?? '').trim();
    if (!nameRaw || isBannerOrHeaderText(nameRaw, nameHeaderNorm)) {
      return;
    }

    const volumeFromCol = volumeCol ? String(rawFields[volumeCol] ?? '').trim() : '';
    const volume = volumeFromCol || currentVolume || 'General';
    const accountRaw = accountCol ? String(rawFields[accountCol] ?? '').trim() : '';
    const designationRaw = designationCol ? String(rawFields[designationCol] ?? '').trim() : '';

    const openingBalance = effOpeningCol ? parseNumericValue(rawFields[effOpeningCol]) : 0;

    let annualDeposit: number | undefined;
    let monthlyDeposit = 0;

    if (monthlyCol) {
      monthlyDeposit = parseNumericValue(rawFields[monthlyCol]);
      annualDeposit = monthlyDeposit * 12;
    } else if (monthColumns.length > 0) {
      const monthSum = monthColumns.reduce(
        (sum, col) => sum + parseNumericValue(rawFields[col]),
        0
      );
      const totalFromCol = totalDepositCol ? parseNumericValue(rawFields[totalDepositCol]) : 0;
      annualDeposit = totalFromCol > 0 ? totalFromCol : monthSum;
      monthlyDeposit = annualDeposit / 12;
    } else if (totalDepositCol) {
      annualDeposit = parseNumericValue(rawFields[totalDepositCol]);
      monthlyDeposit = annualDeposit / 12;
    }

    const advanceAdjustment = effAdvanceCol ? parseNumericValue(rawFields[effAdvanceCol]) : 0;
    const withdrawal = effWithdrawalCol ? parseNumericValue(rawFields[effWithdrawalCol]) : 0;

    let recordedInterest: number | undefined;
    let statusNote: string | undefined;
    if (effInterestCol) {
      const intVal = rawFields[effInterestCol];
      if (hasNumericContent(intVal)) {
        recordedInterest = parseNumericValue(intVal);
      } else if (String(intVal ?? '').trim()) {
        statusNote = String(intVal).trim();
      }
    }

    const recordedInterestRate =
      (effInterestCol ? extractRateFromHeader(effInterestCol) : undefined) ?? inferredRateFromData;

    let recordedClosingBalance: number | undefined;
    if (effClosingCol) {
      const cbVal = rawFields[effClosingCol];
      if (hasNumericContent(cbVal)) {
        recordedClosingBalance = parseNumericValue(cbVal);
      } else if (!statusNote && String(cbVal ?? '').trim()) {
        statusNote = String(cbVal).trim();
      }
    }

    profiles.push({
      id: `gpf-${sheetName}-${idx + 1}-${(accountRaw || nameRaw).replace(/\s+/g, '-').toLowerCase()}`,
      rowIndex: effectiveHeaderEndRow + idx + 2,
      name: nameRaw,
      volume,
      accountNo: accountRaw,
      designation: designationRaw || '—',
      openingBalance,
      monthlyDeposit,
      annualDeposit,
      advanceAdjustment,
      withdrawal,
      recordedInterest,
      recordedInterestRate,
      recordedClosingBalance,
      statusNote,
      rawFields,
    });
  });

  if (profiles.length === 0) {
    return null;
  }

  return {
    sheetName,
    financialYear: resolvedFy || inferFinancialYearFromHeadersOrSheet(headers, sheetName, detectedFy),
    headers,
    profiles,
  };
}

export async function parseExcelFile(file: File): Promise<LedgerDataset> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

  if (!workbook.SheetNames.length) {
    throw new Error('The uploaded workbook contains no worksheets.');
  }

  const parsedSheets: LedgerSheet[] = [];
  for (const name of workbook.SheetNames) {
    const worksheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const sheetResult = parseWorksheetRows(rows, name);
    if (sheetResult && sheetResult.profiles.length > 0) {
      parsedSheets.push(sheetResult);
    }
  }

  if (parsedSheets.length === 0) {
    throw new Error('No subscriber profiles could be extracted from this spreadsheet.');
  }

  // Sort sheets chronologically when financialYear is available so the latest year is last
  if (parsedSheets.length > 1) {
    parsedSheets.sort((a, b) => {
      const fyA = a.financialYear || '';
      const fyB = b.financialYear || '';
      if (fyA && fyB) {
        return fyA.localeCompare(fyB, undefined, { numeric: true });
      }
      return 0;
    });
  }

  // Default to the latest non-empty sheet (useful for multi-year workbooks like 2023-24, 2024-25, 2025-26)
  const activeSheet = parsedSheets[parsedSheets.length - 1];

  return {
    profiles: activeSheet.profiles,
    headers: activeSheet.headers,
    fileName: file.name,
    sheetName: activeSheet.sheetName,
    financialYear: activeSheet.financialYear,
    uploadedAt: new Date().toISOString(),
    parserVersion: CURRENT_PARSER_VERSION,
    sheets: parsedSheets.length > 1 ? parsedSheets : undefined,
  };
}

function normalizeSingleSheetData(
  sheet: LedgerSheet
): LedgerSheet | null {
  const origHeaders = [...sheet.headers];
  const headers = origHeaders.map((h) => (h === 'Column 1' ? 'ক্রমিক নং' : h));

  const monthColumns = headers.filter((h) => {
    const lower = toAsciiDigits(h).toLowerCase();
    return MONTH_KEYWORDS.some((kw) => lower.includes(kw));
  });

  const sheetLower = sheet.sheetName.toLowerCase();
  const isLikelyNonLedgerSheetName =
    sheet.sheetName.includes('চেক ইস্যু') ||
    sheet.sheetName.trim() === 'চিঠি' ||
    sheetLower.includes('cheque') ||
    sheetLower.includes('check issue');

  const nameCol = findMatchingHeader(headers, [
    'কর্মকর্তা কর্মচারী',
    'কর্মকর্তা',
    'কর্মচারী',
    'নাম',
    'name',
    'employee name',
    'subscriber name',
  ]);
  const volumeCol = findMatchingHeader(headers, ['volume', 'vol', 'ভলিউম']);
  const accountCol = findMatchingHeader(headers, ['id account no', 'account no', 'gpf no', 'id', 'ক্রমিক নং', 'ক্র. নং']);
  const designationCol = findMatchingHeader(headers, ['designation', 'পদবি', 'পদবী', 'post']);
  const closingCols = headers.filter(
    (h) => h.includes('সমাপনী স্থিতি') || h.includes('সমাপনি স্থিতি') || h.includes('সমাপনী')
  );
  let openingCol =
    findMatchingHeader(headers, ['opening balance', 'প্রারম্ভিক']) ??
    (closingCols.length >= 2 ? closingCols[0] : undefined);
  let recordedClosingCol =
    findMatchingHeader(headers, ['closing balance']) ??
    (closingCols.length >= 1 ? closingCols[closingCols.length - 1] : undefined);
  const totalDepositCol = findMatchingHeader(headers, ['total deposit', 'মোট জমা', 'মোট']);
  let interestCol = findMatchingHeader(headers, ['শতকরা', 'সুদ', 'মুনাফা', 'interest']);
  let advanceCol = findMatchingHeader(headers, [
    'অগ্রীম মঞ্জুরি সমন্বয়',
    'অগ্রিম মঞ্জুরি সমন্বয়',
    'মঞ্জুরি সমন্বয়',
    'advance adjustment',
    'সমন্বয়',
  ]);
  let withdrawalCol = findMatchingHeader(headers, ['withdrawal', 'উত্তোলন']);

  const hasGpfLedgerColumns =
    monthColumns.length > 0 ||
    Boolean(openingCol || recordedClosingCol || totalDepositCol || interestCol);

  if (isLikelyNonLedgerSheetName || !hasGpfLedgerColumns || !nameCol) {
    return null;
  }

  const resolvedFy = inferFinancialYearFromHeadersOrSheet(headers, sheet.sheetName, sheet.financialYear);
  let inferredRateFromData: number | undefined;

  const totalIdx = totalDepositCol ? headers.indexOf(totalDepositCol) : -1;
  if (
    monthColumns.length >= 6 &&
    totalIdx !== -1 &&
    !openingCol &&
    !recordedClosingCol &&
    headers.length >= totalIdx + 7 &&
    /^Column \d+$/i.test(headers[totalIdx + 1])
  ) {
    const rateSamples: number[] = [];
    for (const p of sheet.profiles) {
      const obVal = parseNumericValue(p.rawFields[origHeaders[totalIdx + 1]]);
      const intVal = parseNumericValue(p.rawFields[origHeaders[totalIdx + 2]]);
      if (obVal > 100 && intVal > 0) {
        const pct = Math.round((intVal / obVal) * 10000) / 100;
        if (pct > 1 && pct < 30) rateSamples.push(pct);
      }
      if (rateSamples.length >= 10) break;
    }
    if (rateSamples.length > 0) {
      inferredRateFromData = rateSamples[0];
    }

    const prevFyLabel = resolvedFy ? getPreviousFyLabel(resolvedFy) : undefined;
    headers[totalIdx + 1] = prevFyLabel ? `${prevFyLabel} অর্থ বছরের সমাপনী স্থিতি` : 'প্রারম্ভিক স্থিতি';
    headers[totalIdx + 2] = inferredRateFromData ? `শতকরা ${inferredRateFromData}%` : 'মুনাফা';
    headers[totalIdx + 3] = 'অগ্রীম মঞ্জুরি সমন্বয়';
    headers[totalIdx + 4] = 'মোট (2)';
    headers[totalIdx + 5] = 'উত্তোলন';
    headers[totalIdx + 6] = resolvedFy ? `${resolvedFy} অর্থ বছরের সমাপনী স্থিতি` : 'সমাপনী স্থিতি';

    openingCol = headers[totalIdx + 1];
    interestCol = headers[totalIdx + 2];
    advanceCol = headers[totalIdx + 3];
    withdrawalCol = headers[totalIdx + 5];
    recordedClosingCol = headers[totalIdx + 6];
  }

  const nameHeaderNorm = normalizeHeader(nameCol);
  const cleanedProfiles: SubscriberProfile[] = [];
  let currentVolume = 'ভলিউম -1..3';

  sheet.profiles.forEach((p, idx) => {
    const raw: Record<string, string | number> = {};
    origHeaders.forEach((origH, i) => {
      raw[headers[i]] = p.rawFields[origH] ?? '';
    });

    const rowValues = Object.values(raw);
    const marker = extractVolumeMarker(rowValues);
    if (marker) {
      currentVolume = marker;
      return;
    }

    const nameRaw = String(raw[nameCol] ?? '').trim();
    if (!nameRaw || isBannerOrHeaderText(nameRaw, nameHeaderNorm)) {
      return;
    }

    const volumeFromCol = volumeCol ? String(raw[volumeCol] ?? '').trim() : '';
    const volume =
      volumeFromCol ||
      (p.volume && p.volume !== 'Unassigned' ? p.volume : currentVolume);
    const accountRaw = accountCol ? String(raw[accountCol] ?? '').trim() : '';
    const designationRaw = designationCol ? String(raw[designationCol] ?? '').trim() : p.designation;
    const openingBalance = openingCol ? parseNumericValue(raw[openingCol]) : p.openingBalance;
    const annualDeposit = totalDepositCol ? parseNumericValue(raw[totalDepositCol]) : p.annualDeposit;
    const monthlyDeposit =
      annualDeposit !== undefined ? annualDeposit / 12 : p.monthlyDeposit;
    const advanceAdjustment = advanceCol
      ? parseNumericValue(raw[advanceCol])
      : p.advanceAdjustment ?? 0;
    const withdrawal = withdrawalCol ? parseNumericValue(raw[withdrawalCol]) : p.withdrawal;

    let recordedInterest: number | undefined;
    let statusNote: string | undefined;
    if (interestCol) {
      const intVal = raw[interestCol];
      if (hasNumericContent(intVal)) {
        recordedInterest = parseNumericValue(intVal);
      } else if (String(intVal ?? '').trim()) {
        statusNote = String(intVal).trim();
      }
    }

    const recordedInterestRate =
      (interestCol ? extractRateFromHeader(interestCol) : undefined) ??
      inferredRateFromData ??
      p.recordedInterestRate;

    let recordedClosingBalance: number | undefined;
    if (recordedClosingCol) {
      const cbVal = raw[recordedClosingCol];
      if (hasNumericContent(cbVal)) {
        recordedClosingBalance = parseNumericValue(cbVal);
      } else if (!statusNote && String(cbVal ?? '').trim()) {
        statusNote = String(cbVal).trim();
      }
    }

    cleanedProfiles.push({
      ...p,
      id: `gpf-${sheet.sheetName}-${idx + 1}-${(accountRaw || nameRaw).replace(/\s+/g, '-').toLowerCase()}`,
      name: nameRaw,
      volume,
      accountNo: accountRaw,
      designation: designationRaw || '—',
      openingBalance,
      monthlyDeposit,
      annualDeposit,
      advanceAdjustment,
      withdrawal,
      recordedInterest,
      recordedInterestRate,
      recordedClosingBalance,
      statusNote,
      rawFields: raw,
    });
  });

  if (cleanedProfiles.length === 0) {
    return null;
  }

  return {
    sheetName: sheet.sheetName,
    financialYear: resolvedFy || inferFinancialYearFromHeadersOrSheet(headers, sheet.sheetName, sheet.financialYear),
    headers,
    profiles: cleanedProfiles,
  };
}

/**
 * Re-normalizes an older cached dataset so Bangla columns, Volume sections,
 * advance adjustments, financial year, multi-sheet records, and text status notes display accurately.
 */
export function normalizeExistingDataset(dataset: LedgerDataset): LedgerDataset {
  if (dataset.parserVersion === CURRENT_PARSER_VERSION) {
    return dataset;
  }

  const normalizedSheets = Array.isArray(dataset.sheets) && dataset.sheets.length > 0
    ? dataset.sheets
        .map((s) => normalizeSingleSheetData(s))
        .filter((s): s is LedgerSheet => s !== null && s.profiles.length > 0)
    : undefined;

  if (normalizedSheets && normalizedSheets.length > 0) {
    normalizedSheets.sort((a, b) => (a.financialYear || '').localeCompare(b.financialYear || '', undefined, { numeric: true }));
    const latest = normalizedSheets[normalizedSheets.length - 1];
    return {
      ...dataset,
      sheetName: latest.sheetName,
      headers: latest.headers,
      financialYear: latest.financialYear,
      parserVersion: CURRENT_PARSER_VERSION,
      profiles: latest.profiles,
      sheets: normalizedSheets.length > 1 ? normalizedSheets : undefined,
    };
  }

  const normalizedTop = normalizeSingleSheetData({
    sheetName: dataset.sheetName,
    financialYear: dataset.financialYear,
    headers: dataset.headers,
    profiles: dataset.profiles,
  });

  if (!normalizedTop) {
    return {
      ...dataset,
      parserVersion: CURRENT_PARSER_VERSION,
    };
  }

  return {
    ...dataset,
    headers: normalizedTop.headers,
    financialYear: normalizedTop.financialYear,
    parserVersion: CURRENT_PARSER_VERSION,
    profiles: normalizedTop.profiles,
  };
}
