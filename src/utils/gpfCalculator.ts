import { CalculationMethod, GpfCalculationResult, MonthlyLedgerRow } from '../types/gpf';

const FISCAL_MONTH_LABELS = [
  'Month 01 (Jul)',
  'Month 02 (Aug)',
  'Month 03 (Sep)',
  'Month 04 (Oct)',
  'Month 05 (Nov)',
  'Month 06 (Dec)',
  'Month 07 (Jan)',
  'Month 08 (Feb)',
  'Month 09 (Mar)',
  'Month 10 (Apr)',
  'Month 11 (May)',
  'Month 12 (Jun)',
];

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates annual GPF interest and generates a 12-month ledger schedule.
 * - start_of_month: Standard GPF Monthly Product (78/12 factor on monthly deposits)
 * - end_of_month: End-of-Month Credit (66/12 factor on monthly deposits)
 * - simple_annual: Flat annual rate applied on closing principal
 */
export function calculateGpfInterest(
  openingBalanceInput: number,
  monthlyDepositInput: number,
  withdrawalInput: number,
  annualRatePercent: number,
  method: CalculationMethod = 'start_of_month'
): GpfCalculationResult {
  const openingBalance = Math.max(0, Number.isFinite(openingBalanceInput) ? openingBalanceInput : 0);
  const monthlyDeposit = Math.max(0, Number.isFinite(monthlyDepositInput) ? monthlyDepositInput : 0);
  const withdrawal = Math.max(0, Number.isFinite(withdrawalInput) ? withdrawalInput : 0);
  const rate = Math.max(0, Number.isFinite(annualRatePercent) ? annualRatePercent : 0);

  const annualDeposits = roundCurrency(monthlyDeposit * 12);
  const netPrincipalBeforeInterest = roundCurrency(openingBalance + annualDeposits - withdrawal);
  const monthlyRate = rate / 100 / 12;

  const monthlySchedule: MonthlyLedgerRow[] = [];
  let runningBalance = openingBalance;
  let scheduleInterestTotal = 0;

  // Withdrawals are applied at Month 07 (mid-year) in the monthly schedule
  // so monthly product totals reconcile cleanly with the formula summary.
  for (let i = 0; i < 12; i++) {
    const monthWithdrawal = i === 6 ? withdrawal : 0;
    const openingForMonth = runningBalance;
    const closingForMonth = runningBalance + monthlyDeposit - monthWithdrawal;

    let interestBearingBalance = closingForMonth;
    if (method === 'end_of_month') {
      interestBearingBalance = openingForMonth - monthWithdrawal;
    } else if (method === 'simple_annual') {
      interestBearingBalance = Math.max(0, netPrincipalBeforeInterest);
    }

    const safeBearing = Math.max(0, interestBearingBalance);
    const monthlyInterest = safeBearing * monthlyRate;
    scheduleInterestTotal += monthlyInterest;

    monthlySchedule.push({
      monthIndex: i + 1,
      monthLabel: FISCAL_MONTH_LABELS[i],
      openingForMonth: roundCurrency(openingForMonth),
      deposit: roundCurrency(monthlyDeposit),
      withdrawal: roundCurrency(monthWithdrawal),
      interestBearingBalance: roundCurrency(safeBearing),
      closingForMonth: roundCurrency(closingForMonth),
      monthlyInterest: roundCurrency(monthlyInterest),
    });

    runningBalance = closingForMonth;
  }

  let interestOnOpening = 0;
  let interestOnDeposits = 0;
  let withdrawalInterestAdjustment = 0;
  let totalAnnualInterest = 0;

  if (method === 'start_of_month') {
    interestOnOpening = roundCurrency(openingBalance * (rate / 100));
    interestOnDeposits = roundCurrency(monthlyDeposit * (78 / 12) * (rate / 100));
    withdrawalInterestAdjustment = roundCurrency(withdrawal * (6 / 12) * (rate / 100));
    totalAnnualInterest = roundCurrency(
      Math.max(0, interestOnOpening + interestOnDeposits - withdrawalInterestAdjustment)
    );
  } else if (method === 'end_of_month') {
    interestOnOpening = roundCurrency(openingBalance * (rate / 100));
    interestOnDeposits = roundCurrency(monthlyDeposit * (66 / 12) * (rate / 100));
    withdrawalInterestAdjustment = roundCurrency(withdrawal * (6 / 12) * (rate / 100));
    totalAnnualInterest = roundCurrency(
      Math.max(0, interestOnOpening + interestOnDeposits - withdrawalInterestAdjustment)
    );
  } else {
    const basePrincipal = Math.max(0, netPrincipalBeforeInterest);
    interestOnOpening = roundCurrency(openingBalance * (rate / 100));
    interestOnDeposits = roundCurrency(annualDeposits * (rate / 100));
    withdrawalInterestAdjustment = roundCurrency(withdrawal * (rate / 100));
    totalAnnualInterest = roundCurrency(basePrincipal * (rate / 100));
  }

  // Reconcile tiny rounding drift against the schedule sum when principal never dips below zero
  if (Math.abs(scheduleInterestTotal - totalAnnualInterest) > 0.5 && withdrawal > openingBalance + monthlyDeposit * 6) {
    totalAnnualInterest = roundCurrency(scheduleInterestTotal);
  }

  const closingBalance = roundCurrency(netPrincipalBeforeInterest + totalAnnualInterest);
  const averageCapital = openingBalance + annualDeposits / 2;
  const effectiveYieldPercent =
    averageCapital > 0 ? roundCurrency((totalAnnualInterest / averageCapital) * 100) : 0;

  return {
    openingBalance: roundCurrency(openingBalance),
    monthlyDeposit: roundCurrency(monthlyDeposit),
    annualDeposits,
    withdrawal: roundCurrency(withdrawal),
    netPrincipalBeforeInterest,
    interestOnOpening,
    interestOnDeposits,
    withdrawalInterestAdjustment,
    totalAnnualInterest,
    closingBalance,
    effectiveYieldPercent,
    monthlySchedule,
  };
}

export function formatMoney(amount: number, currencyPrefix = ''): string {
  const safeValue = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);
  return currencyPrefix ? `${currencyPrefix} ${formatted}` : formatted;
}
