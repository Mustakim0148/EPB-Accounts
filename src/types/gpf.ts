export type CalculationMethod = 'start_of_month' | 'end_of_month' | 'simple_annual';

export interface SubscriberProfile {
  id: string;
  rowIndex: number;
  name: string;
  volume: string;
  accountNo: string;
  designation: string;
  openingBalance: number;
  monthlyDeposit: number;
  annualDeposit?: number;
  advanceAdjustment?: number;
  withdrawal: number;
  recordedInterest?: number;
  recordedInterestRate?: number;
  recordedClosingBalance?: number;
  statusNote?: string;
  rawFields: Record<string, string | number>;
}

export interface LedgerSheet {
  sheetName: string;
  financialYear?: string;
  headers: string[];
  profiles: SubscriberProfile[];
}

export interface LedgerDataset {
  profiles: SubscriberProfile[];
  headers: string[];
  fileName: string;
  sheetName: string;
  financialYear?: string;
  uploadedAt: string;
  parserVersion?: number;
  revisionId?: string;
  sheets?: LedgerSheet[];
}

export interface GpfSettings {
  interestRate: number;
  method: CalculationMethod;
  financialYear: string;
  currencyPrefix: string;
}

export interface MonthlyLedgerRow {
  monthIndex: number;
  monthLabel: string;
  openingForMonth: number;
  deposit: number;
  withdrawal: number;
  interestBearingBalance: number;
  closingForMonth: number;
  monthlyInterest: number;
}

export interface GpfCalculationResult {
  openingBalance: number;
  monthlyDeposit: number;
  annualDeposits: number;
  withdrawal: number;
  netPrincipalBeforeInterest: number;
  interestOnOpening: number;
  interestOnDeposits: number;
  withdrawalInterestAdjustment: number;
  totalAnnualInterest: number;
  closingBalance: number;
  effectiveYieldPercent: number;
  monthlySchedule: MonthlyLedgerRow[];
}
