import type {
  IncomeItem,
  TransactionItem,
  MortgageItem,
  DebtItem,
  BudgetLimitItem,
  CreditCardItem,
  RecurringBillItem,
} from '../context/FinanceContext';
import {
  type BocRatesSnapshot,
  getBocRatesAsOfMonth,
  getBocRateDeltaBetween,
} from './bocRates';

export interface VariableRateOptions {
  bocRates?: BocRatesSnapshot | null;
  rateShockBps?: number; // e.g. +25, +50, +100 bps simulated BoC hike
}

export interface EffectiveVariableRateInfo {
  baseRate: number;
  effectiveRate: number;
  bocDeltaPercent: number;
  shockDeltaPercent: number;
  totalDeltaPercent: number;
  isVariableAdjusted: boolean;
  primeRateUsed: number | null;
  policyRateUsed: number | null;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  CAD: '$',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMoney(amount: number, currency = 'CAD', maximumFractionDigits = 0): string {
  const symbol = CURRENCY_SYMBOLS[currency] || '$';
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: maximumFractionDigits,
    maximumFractionDigits,
  });
  return safe < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function getYearMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseYearMonth(dateStr?: string): { year: number; month: number } | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (isNaN(year) || isNaN(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function formatMonthLabel(year: number, month1Based: number): string {
  const idx = Math.max(0, Math.min(11, month1Based - 1));
  return `${SHORT_MONTHS[idx]} ${year}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  if (monthKey === 'ALL') return 'All Months';
  const parsed = parseYearMonth(monthKey);
  return parsed ? formatMonthLabel(parsed.year, parsed.month) : monthKey;
}

export function parseLocalDate(dateStr?: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function formatDateSafe(dateStr?: string, locale = 'en-CA', options?: Intl.DateTimeFormatOptions): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr || '—';
  return parsed.toLocaleDateString(locale, options);
}

export function getIncomeItemMonthlyAmount(inc: { amount: string; frequency: string }): number {
  const amount = parseFloat(inc.amount) || 0;
  switch (inc.frequency) {
    case 'weekly':
      return amount * 4.3333;
    case 'biweekly':
      return amount * 2.1667;
    case 'quarterly':
      return amount / 3;
    case 'yearly':
      return amount / 12;
    default:
      return amount;
  }
}

export function getIncomeItemTaxBreakdown(
  inc: IncomeItem,
  defaultTaxRate = 25,
  useNetIncome = true
): {
  enteredMonthly: number;
  grossMonthly: number;
  taxMonthly: number;
  netMonthly: number;
  effectiveMonthly: number;
  appliedTaxRate: number;
  taxType: 'after_tax' | 'pre_tax';
} {
  const enteredMonthly = getIncomeItemMonthlyAmount(inc);
  const taxType: 'after_tax' | 'pre_tax' = inc.taxType === 'after_tax' ? 'after_tax' : 'pre_tax';
  const hasCustomRate = inc.taxRate !== undefined && inc.taxRate !== '' && !isNaN(parseFloat(inc.taxRate));
  const rawRate = hasCustomRate
    ? parseFloat(inc.taxRate as string)
    : taxType === 'after_tax'
    ? 0
    : defaultTaxRate;
  const appliedTaxRate = Math.max(0, Math.min(60, Number.isFinite(rawRate) ? rawRate : 0));

  if (taxType === 'after_tax') {
    const netMonthly = enteredMonthly;
    const grossMonthly =
      appliedTaxRate > 0 && appliedTaxRate < 100
        ? netMonthly / (1 - appliedTaxRate / 100)
        : netMonthly;
    const taxMonthly = Math.max(0, grossMonthly - netMonthly);
    return {
      enteredMonthly,
      grossMonthly,
      taxMonthly,
      netMonthly,
      effectiveMonthly: useNetIncome ? netMonthly : grossMonthly,
      appliedTaxRate,
      taxType,
    };
  }

  const grossMonthly = enteredMonthly;
  const taxMonthly = grossMonthly * (appliedTaxRate / 100);
  const netMonthly = grossMonthly - taxMonthly;
  return {
    enteredMonthly,
    grossMonthly,
    taxMonthly: useNetIncome ? taxMonthly : 0,
    netMonthly,
    effectiveMonthly: useNetIncome ? netMonthly : grossMonthly,
    appliedTaxRate,
    taxType,
  };
}

export interface EarnerIncomeSummary {
  earner: string;
  sourceCount: number;
  grossMonthly: number;
  taxMonthly: number;
  netMonthly: number;
  sharePercent: number;
}

export function getEarnerIncomeBreakdown(
  income: IncomeItem[],
  defaultTaxRate = 25
): EarnerIncomeSummary[] {
  const map: Record<string, { count: number; gross: number; tax: number; net: number }> = {};
  let totalNet = 0;
  for (const inc of income) {
    const earner = (inc.earner || 'Primary Earner').trim() || 'Primary Earner';
    const b = getIncomeItemTaxBreakdown(inc, defaultTaxRate, true);
    if (!map[earner]) {
      map[earner] = { count: 0, gross: 0, tax: 0, net: 0 };
    }
    map[earner].count += 1;
    map[earner].gross += b.grossMonthly;
    map[earner].tax += b.taxMonthly;
    map[earner].net += b.netMonthly;
    totalNet += b.netMonthly;
  }
  return Object.entries(map)
    .map(([earner, v]) => ({
      earner,
      sourceCount: v.count,
      grossMonthly: v.gross,
      taxMonthly: v.tax,
      netMonthly: v.net,
      sharePercent: totalNet > 0 ? (v.net / totalNet) * 100 : 0,
    }))
    .sort((a, b) => b.netMonthly - a.netMonthly);
}

export function getMonthlyIncome(income: IncomeItem[]): number {
  return income.reduce((sum, inc) => sum + getIncomeItemMonthlyAmount(inc), 0);
}

export function getHouseholdIncomeTotals(
  income: IncomeItem[],
  defaultTaxRate = 25,
  useNetIncome = true
): {
  grossMonthlyIncome: number;
  estimatedMonthlyTax: number;
  netMonthlyIncome: number;
  effectiveIncomeUsed: number;
} {
  return income.reduce(
    (acc, inc) => {
      const b = getIncomeItemTaxBreakdown(inc, defaultTaxRate, useNetIncome);
      return {
        grossMonthlyIncome: acc.grossMonthlyIncome + b.grossMonthly,
        estimatedMonthlyTax: acc.estimatedMonthlyTax + b.taxMonthly,
        netMonthlyIncome: acc.netMonthlyIncome + b.netMonthly,
        effectiveIncomeUsed: acc.effectiveIncomeUsed + b.effectiveMonthly,
      };
    },
    {
      grossMonthlyIncome: 0,
      estimatedMonthlyTax: 0,
      netMonthlyIncome: 0,
      effectiveIncomeUsed: 0,
    }
  );
}

export function getRecurringBillMonthlyAmount(bill: { amount: string; frequency: string }): number {
  const amount = parseFloat(bill.amount) || 0;
  switch (bill.frequency) {
    case 'weekly':
      return amount * 4.3333;
    case 'biweekly':
      return amount * 2.1667;
    case 'quarterly':
      return amount / 3;
    case 'yearly':
      return amount / 12;
    default:
      return amount;
  }
}

export function getEffectiveVariableRateInfo(
  m: MortgageItem,
  options?: VariableRateOptions,
  targetMonthKey?: string
): EffectiveVariableRateInfo {
  const baseRate = parseFloat(m.interestRate || '0') || 0;
  const isVar = m.loanType === 'variable' || m.loanType === 'heloc';
  const shockDeltaPercent = isVar && options?.rateShockBps ? options.rateShockBps / 100 : 0;

  if (!isVar || (!options?.bocRates && shockDeltaPercent === 0)) {
    return {
      baseRate,
      effectiveRate: baseRate,
      bocDeltaPercent: 0,
      shockDeltaPercent: 0,
      totalDeltaPercent: 0,
      isVariableAdjusted: false,
      primeRateUsed: options?.bocRates?.primeRate ?? null,
      policyRateUsed: options?.bocRates?.policyRate ?? null,
    };
  }

  const bocRates = options?.bocRates;
  const anchor = getMortgageAnchor(m);
  const anchorKey = `${anchor.year}-${String(anchor.month).padStart(2, '0')}`;
  const resolvedMonthKey = targetMonthKey || getYearMonthKey();
  const targetBoc = targetMonthKey
    ? getBocRatesAsOfMonth(bocRates, resolvedMonthKey)
    : bocRates
    ? { policyRate: bocRates.policyRate, primeRate: bocRates.primeRate }
    : null;

  const hasPrimeSpread =
    m.primeSpread !== undefined &&
    m.primeSpread !== '' &&
    !Number.isNaN(parseFloat(m.primeSpread));

  let bocDeltaPercent = 0;
  let effectiveRate = baseRate;

  if (hasPrimeSpread && targetBoc) {
    const spread = parseFloat(m.primeSpread!);
    effectiveRate = Math.max(0.1, targetBoc.primeRate + spread + shockDeltaPercent);
    bocDeltaPercent = Number((effectiveRate - shockDeltaPercent - baseRate).toFixed(2));
  } else {
    bocDeltaPercent = bocRates
      ? getBocRateDeltaBetween(bocRates, anchorKey, targetMonthKey)
      : 0;
    effectiveRate = Math.max(0.1, baseRate + bocDeltaPercent + shockDeltaPercent);
  }

  const totalDeltaPercent = Number((effectiveRate - baseRate).toFixed(2));

  return {
    baseRate,
    effectiveRate: Number(effectiveRate.toFixed(2)),
    bocDeltaPercent: Number(bocDeltaPercent.toFixed(2)),
    shockDeltaPercent: Number(shockDeltaPercent.toFixed(2)),
    totalDeltaPercent,
    isVariableAdjusted: Math.abs(totalDeltaPercent) >= 0.005,
    primeRateUsed: targetBoc?.primeRate ?? bocRates?.primeRate ?? null,
    policyRateUsed: targetBoc?.policyRate ?? bocRates?.policyRate ?? null,
  };
}

export function getPropertyMonthlyExpenses(
  m: MortgageItem,
  rateOptions?: VariableRateOptions
): {
  mortgage: number;
  propertyTax: number;
  insurance: number;
  hoa: number;
  totalMonthly: number;
  totalAnnual: number;
} {
  let baseMortgage = parseFloat(m.monthlyPayment || '0') || 0;
  const snap = getMortgageSnapshotAsOf(m, new Date(), rateOptions);
  if (snap.liveBalance <= 0.01) {
    baseMortgage = 0;
  } else if (rateOptions && (m.loanType === 'variable' || m.loanType === 'heloc')) {
    if (snap.currentMonthPayment > 0) {
      baseMortgage =
        m.paymentFrequency === 'accelerated'
          ? snap.currentMonthPayment / (13 / 12)
          : snap.currentMonthPayment;
    }
  }
  const mortgage = m.paymentFrequency === 'accelerated' ? baseMortgage * (13 / 12) : baseMortgage;
  const propertyTax = (parseFloat(m.propertyTaxAnnual || '0') || 0) / 12;
  const insurance = parseFloat(m.homeInsuranceMonthly || '0') || 0;
  const hoa = parseFloat(m.hoaMonthly || '0') || 0;
  const totalMonthly = mortgage + propertyTax + insurance + hoa;
  return {
    mortgage,
    propertyTax,
    insurance,
    hoa,
    totalMonthly,
    totalAnnual: totalMonthly * 12,
  };
}

/**
 * Canadian fixed-rate mortgages compound semi-annually by law;
 * variable-rate mortgages and HELOCs typically compound monthly.
 */
export function getEffectiveMonthlyRate(
  annualRatePercent: number,
  loanType: 'fixed' | 'variable' | 'heloc' = 'fixed'
): number {
  const r = annualRatePercent / 100;
  if (r <= 0) return 0;
  if (loanType === 'fixed') {
    return Math.pow(1 + r / 2, 1 / 6) - 1;
  }
  return r / 12;
}

export function calculateMortgagePayment(
  principal: number,
  annualRatePercent: number,
  termMonths: number,
  loanType: 'fixed' | 'variable' | 'heloc' = 'fixed'
): number {
  if (principal <= 0 || termMonths <= 0) return 0;
  const monthlyRate = getEffectiveMonthlyRate(annualRatePercent, loanType);
  if (monthlyRate === 0) return principal / termMonths;
  return (
    (principal * monthlyRate * Math.pow(1 + monthlyRate, termMonths)) /
    (Math.pow(1 + monthlyRate, termMonths) - 1)
  );
}

export interface AmortizationMonthRow {
  monthIndex: number; // 1..N
  dateISO: string; // YYYY-MM-01
  label: string; // e.g. "Dec 2026"
  year: number;
  effectiveRate: number; // Annual rate (%) applied in this month
  openingBalance: number;
  payment: number;
  principalPaid: number;
  interestPaid: number;
  closingBalance: number;
  cumulativePrincipal: number;
  cumulativeInterest: number;
  equity: number;
  ltv: number;
}

function getMortgageAnchor(mortgage: MortgageItem): {
  year: number;
  month: number;
  openingBalance: number;
  source: 'checkpoint' | 'startDate' | 'today';
} {
  const checkpoint = parseYearMonth(mortgage.balanceAsOfDate);
  const currentBal = parseFloat(mortgage.currentBalance || '0') || 0;
  if (checkpoint) {
    return {
      year: checkpoint.year,
      month: checkpoint.month,
      openingBalance: Math.max(0, currentBal),
      source: 'checkpoint',
    };
  }

  const start = parseYearMonth(mortgage.startDate);
  const origAmt = parseFloat(mortgage.originalAmount || '0') || 0;
  if (start && origAmt > 0) {
    return {
      year: start.year,
      month: start.month,
      openingBalance: origAmt,
      source: 'startDate',
    };
  }

  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    openingBalance: Math.max(0, currentBal || origAmt),
    source: 'today',
  };
}

export function buildMortgageAmortizationSchedule(
  mortgage: MortgageItem,
  extraMonthly = 0,
  annualLumpSum = 0,
  rateOptions?: VariableRateOptions
): AmortizationMonthRow[] {
  const anchor = getMortgageAnchor(mortgage);
  let balance = anchor.openingBalance;
  if (balance <= 0) return [];

  const propertyValue = parseFloat(mortgage.propertyValue || '0') || balance;
  const baseRate = parseFloat(mortgage.interestRate || '0') || 0;
  const termMonths = Math.max(1, parseInt(mortgage.termMonths || '300', 10) || 300);
  const isVariable = mortgage.loanType === 'variable' || mortgage.loanType === 'heloc';
  const isAdjustablePayment = isVariable && mortgage.variablePaymentType !== 'static';
  const todayMonthKey = getYearMonthKey();

  const initialBaseMonthly =
    parseFloat(mortgage.monthlyPayment || '0') ||
    calculateMortgagePayment(balance, baseRate, termMonths, mortgage.loanType);

  let currentBaseMonthly = initialBaseMonthly;
  let lastRateApplied = baseRate;

  const rows: AmortizationMonthRow[] = [];
  let cumulativePrincipal = 0;
  let cumulativeInterest = 0;

  let year = anchor.year;
  let month = anchor.month;

  for (let monthIndex = 1; monthIndex <= 480 && balance > 0.01; monthIndex++) {
    const openingBalance = balance;
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const dateISO = `${monthKey}-01`;
    const label = formatMonthLabel(year, month);

    // Apply BoC historical hikes/cuts for variable/HELOC loans, and apply simulated shock from current month onward
    let monthRate = baseRate;
    if (isVariable && rateOptions) {
      const shockForMonth = monthKey >= todayMonthKey ? (rateOptions.rateShockBps || 0) : 0;
      const rateInfo = getEffectiveVariableRateInfo(
        mortgage,
        { bocRates: rateOptions.bocRates, rateShockBps: shockForMonth },
        monthKey <= todayMonthKey ? monthKey : undefined
      );
      monthRate = rateInfo.effectiveRate;
    }

    if (isAdjustablePayment && rateOptions && Math.abs(monthRate - lastRateApplied) >= 0.005) {
      const remainingTerm = Math.max(12, termMonths - (monthIndex - 1));
      const recalculated = calculateMortgagePayment(
        openingBalance,
        monthRate,
        remainingTerm,
        mortgage.loanType
      );
      if (recalculated > 0) {
        currentBaseMonthly = recalculated;
      }
      lastRateApplied = monthRate;
    }

    const monthlyRate = getEffectiveMonthlyRate(monthRate, mortgage.loanType);
    const effectiveMonthlyPayment =
      mortgage.paymentFrequency === 'accelerated'
        ? currentBaseMonthly * (13 / 12)
        : currentBaseMonthly;

    const interestPaid = openingBalance * monthlyRate;
    const scheduledPay =
      effectiveMonthlyPayment + extraMonthly + (monthIndex % 12 === 0 ? annualLumpSum : 0);

    if (scheduledPay <= interestPaid) {
      // Static-payment variable mortgage above trigger rate: unpaid interest accrues
      // Continue simulating up to termMonths so balances are never truncated to $0!
      const unpaidInterest = interestPaid - scheduledPay;
      const closingBalance = openingBalance + unpaidInterest;
      cumulativeInterest += interestPaid;
      rows.push({
        monthIndex,
        dateISO,
        label,
        year,
        effectiveRate: monthRate,
        openingBalance,
        payment: scheduledPay,
        principalPaid: 0,
        interestPaid,
        closingBalance,
        cumulativePrincipal,
        cumulativeInterest,
        equity: Math.max(0, propertyValue - closingBalance),
        ltv: propertyValue > 0 ? (closingBalance / propertyValue) * 100 : 0,
      });
      balance = closingBalance;
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
      if (monthIndex >= Math.min(termMonths, 360)) {
        break;
      }
      continue;
    }

    const actualPayment = Math.min(scheduledPay, openingBalance + interestPaid);
    const principalPaid = Math.max(0, actualPayment - interestPaid);
    const closingBalance = Math.max(0, openingBalance - principalPaid);

    cumulativePrincipal += principalPaid;
    cumulativeInterest += interestPaid;

    rows.push({
      monthIndex,
      dateISO,
      label,
      year,
      effectiveRate: monthRate,
      openingBalance,
      payment: actualPayment,
      principalPaid,
      interestPaid,
      closingBalance,
      cumulativePrincipal,
      cumulativeInterest,
      equity: Math.max(0, propertyValue - closingBalance),
      ltv: propertyValue > 0 ? (closingBalance / propertyValue) * 100 : 0,
    });

    balance = closingBalance;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return rows;
}

export interface MortgageLiveSnapshot {
  liveBalance: number;
  originalBalance: number;
  propertyValue: number;
  monthsElapsed: number;
  remainingMonths: number;
  totalScheduledMonths: number;
  currentMonthPayment: number;
  currentMonthPrincipal: number;
  currentMonthInterest: number;
  principalPaidToDate: number;
  interestPaidToDate: number;
  equityToday: number;
  ltvToday: number;
  payoffDateLabel: string;
  balanceAtRenewal: number;
  asOfLabel: string;
  asOfMonthKey: string;
  anchorSource: 'checkpoint' | 'startDate' | 'today';
  baseInterestRate: number;
  effectiveInterestRate: number;
  bocRateDelta: number;
  shockDelta: number;
  triggerRateWarning: boolean;
  schedule: AmortizationMonthRow[];
}

export function getMortgageSnapshotAsOf(
  mortgage: MortgageItem,
  asOfDate: Date = new Date(),
  rateOptions?: VariableRateOptions
): MortgageLiveSnapshot {
  const anchor = getMortgageAnchor(mortgage);
  const schedule = buildMortgageAmortizationSchedule(mortgage, 0, 0, rateOptions);
  const propertyValue = parseFloat(mortgage.propertyValue || '0') || anchor.openingBalance;
  const asOfMonthKey = getYearMonthKey(asOfDate);
  const asOfLabel = formatMonthLabel(asOfDate.getFullYear(), asOfDate.getMonth() + 1);
  const rateInfo = getEffectiveVariableRateInfo(mortgage, rateOptions);
  const renewalYM = parseYearMonth(mortgage.renewalDate);
  const renewalKey = renewalYM
    ? `${renewalYM.year}-${String(renewalYM.month).padStart(2, '0')}`
    : null;

  const renewalRow = renewalKey
    ? schedule.find((r) => r.dateISO.startsWith(renewalKey))
    : undefined;
  const balanceAtRenewal = renewalRow ? renewalRow.closingBalance : 0;
  const triggerRateWarning = schedule.some((r) => r.principalPaid === 0 && r.interestPaid > r.payment);

  if (schedule.length === 0) {
    return {
      liveBalance: anchor.openingBalance,
      originalBalance: anchor.openingBalance,
      propertyValue,
      monthsElapsed: 0,
      remainingMonths: 0,
      totalScheduledMonths: 0,
      currentMonthPayment: 0,
      currentMonthPrincipal: 0,
      currentMonthInterest: 0,
      principalPaidToDate: 0,
      interestPaidToDate: 0,
      equityToday: Math.max(0, propertyValue - anchor.openingBalance),
      ltvToday: propertyValue > 0 ? (anchor.openingBalance / propertyValue) * 100 : 0,
      payoffDateLabel: 'Paid Off',
      balanceAtRenewal: 0,
      asOfLabel,
      asOfMonthKey,
      anchorSource: anchor.source,
      baseInterestRate: rateInfo.baseRate,
      effectiveInterestRate: rateInfo.effectiveRate,
      bocRateDelta: rateInfo.bocDeltaPercent,
      shockDelta: rateInfo.shockDeltaPercent,
      triggerRateWarning: false,
      schedule,
    };
  }

  const firstKey = schedule[0].dateISO.slice(0, 7);
  const lastRow = schedule[schedule.length - 1];
  const lastKey = lastRow.dateISO.slice(0, 7);

  if (asOfMonthKey < firstKey) {
    const first = schedule[0];
    return {
      liveBalance: first.openingBalance,
      originalBalance: anchor.openingBalance,
      propertyValue,
      monthsElapsed: 0,
      remainingMonths: schedule.length,
      totalScheduledMonths: schedule.length,
      currentMonthPayment: first.payment,
      currentMonthPrincipal: first.principalPaid,
      currentMonthInterest: first.interestPaid,
      principalPaidToDate: 0,
      interestPaidToDate: 0,
      equityToday: Math.max(0, propertyValue - first.openingBalance),
      ltvToday: propertyValue > 0 ? (first.openingBalance / propertyValue) * 100 : 0,
      payoffDateLabel: lastRow.label,
      balanceAtRenewal,
      asOfLabel,
      asOfMonthKey,
      anchorSource: anchor.source,
      baseInterestRate: rateInfo.baseRate,
      effectiveInterestRate: first.effectiveRate,
      bocRateDelta: rateInfo.bocDeltaPercent,
      shockDelta: rateInfo.shockDeltaPercent,
      triggerRateWarning,
      schedule,
    };
  }

  if (asOfMonthKey > lastKey) {
    const stillOwed = lastRow.closingBalance > 0.01;
    const endBal = stillOwed ? lastRow.closingBalance : 0;
    return {
      liveBalance: endBal,
      originalBalance: anchor.openingBalance,
      propertyValue,
      monthsElapsed: schedule.length,
      remainingMonths: stillOwed ? 360 : 0,
      totalScheduledMonths: schedule.length,
      currentMonthPayment: stillOwed ? lastRow.payment : 0,
      currentMonthPrincipal: 0,
      currentMonthInterest: stillOwed ? lastRow.interestPaid : 0,
      principalPaidToDate: lastRow.cumulativePrincipal,
      interestPaidToDate: lastRow.cumulativeInterest,
      equityToday: Math.max(0, propertyValue - endBal),
      ltvToday: propertyValue > 0 ? (endBal / propertyValue) * 100 : 0,
      payoffDateLabel: stillOwed ? 'Trigger Rate (Unpaid)' : lastRow.label,
      balanceAtRenewal: stillOwed ? endBal : 0,
      asOfLabel,
      asOfMonthKey,
      anchorSource: anchor.source,
      baseInterestRate: rateInfo.baseRate,
      effectiveInterestRate: lastRow.effectiveRate,
      bocRateDelta: rateInfo.bocDeltaPercent,
      shockDelta: rateInfo.shockDeltaPercent,
      triggerRateWarning,
      schedule,
    };
  }

  let matched = schedule.find((r) => r.dateISO.startsWith(asOfMonthKey));
  if (!matched) {
    matched = [...schedule].reverse().find((r) => r.dateISO.slice(0, 7) <= asOfMonthKey) || schedule[0];
  }

  const endedUnpaid = lastRow.closingBalance > 0.01;
  return {
    liveBalance: matched.closingBalance,
    originalBalance: anchor.openingBalance,
    propertyValue,
    monthsElapsed: matched.monthIndex,
    remainingMonths: Math.max(0, schedule.length - matched.monthIndex),
    totalScheduledMonths: schedule.length,
    currentMonthPayment: matched.payment,
    currentMonthPrincipal: matched.principalPaid,
    currentMonthInterest: matched.interestPaid,
    principalPaidToDate: matched.cumulativePrincipal,
    interestPaidToDate: matched.cumulativeInterest,
    equityToday: matched.equity,
    ltvToday: matched.ltv,
    payoffDateLabel: endedUnpaid ? 'Trigger Rate (40+ yrs)' : lastRow.label,
    balanceAtRenewal,
    asOfLabel: matched.label,
    asOfMonthKey: matched.dateISO.slice(0, 7),
    anchorSource: anchor.source,
    baseInterestRate: rateInfo.baseRate,
    effectiveInterestRate: matched.effectiveRate,
    bocRateDelta: rateInfo.bocDeltaPercent,
    shockDelta: rateInfo.shockDeltaPercent,
    triggerRateWarning,
    schedule,
  };
}

export interface FamilyCashFlowInput {
  income: IncomeItem[];
  mortgages: MortgageItem[];
  recurringBills: RecurringBillItem[];
  transactions: TransactionItem[];
  debts: DebtItem[];
  creditCards: CreditCardItem[];
  effectiveTaxRate: number;
  useNetIncome: boolean;
  liquidSavings?: number;
  monthKey?: string; // YYYY-MM or 'ALL'
  rateOptions?: VariableRateOptions;
}

export interface FamilyCashFlowResult {
  monthKey: string;
  grossMonthlyIncome: number;
  estimatedMonthlyTax: number;
  netMonthlyIncome: number;
  effectiveIncomeUsed: number;
  housingMonthly: number;
  recurringBillsMonthly: number;
  variableSpendingMonthly: number;
  debtPaymentsMonthly: number;
  loanMinimumsMonthly: number;
  ccMinimumsMonthly: number;
  totalMonthlyExpenses: number;
  monthlyNetCashFlow: number;
  isDeficit: boolean;
  monthlyDeficitAmount: number;
  monthlySurplusAmount: number;
  annualNetCashFlow: number;
  savingsRate: number;
  deficitRunwayMonths: number | null;
  categoryTotals: { category: string; amount: number; share: number }[];
  essentialMonthly: number;
  discretionaryMonthly: number;
}

export function calculateFamilyCashFlow(input: FamilyCashFlowInput): FamilyCashFlowResult {
  const monthKey = input.monthKey || getYearMonthKey();
  const clampedTax = Math.max(0, Math.min(60, input.effectiveTaxRate));
  const {
    grossMonthlyIncome,
    estimatedMonthlyTax,
    netMonthlyIncome,
    effectiveIncomeUsed,
  } = getHouseholdIncomeTotals(input.income, clampedTax, input.useNetIncome);

  const housingMonthly = input.mortgages.reduce(
    (sum, m) => sum + getPropertyMonthlyExpenses(m, input.rateOptions).totalMonthly,
    0
  );
  const recurringBillsMonthly = input.recurringBills.reduce(
    (sum, b) => sum + getRecurringBillMonthlyAmount(b),
    0
  );

  const scopedTransactions =
    monthKey === 'ALL'
      ? input.transactions
      : input.transactions.filter((t) => (t.date || '').slice(0, 7) === monthKey);

  // When viewing ALL months, normalize variable transactions to a monthly average
  // so multi-month cumulative totals aren't added to 1 month of housing/income.
  const allMonthDivisor =
    monthKey === 'ALL'
      ? Math.max(
          1,
          new Set(
            input.transactions
              .map((t) => (t.date || '').slice(0, 7))
              .filter((k) => /^\d{4}-\d{2}$/.test(k))
          ).size
        )
      : 1;

  const variableSpendingMonthly =
    scopedTransactions.reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0) / allMonthDivisor;

  const loanMinimumsMonthly = input.debts.reduce(
    (sum, d) => sum + (parseFloat(d.minimum_payment) || 0),
    0
  );
  const ccMinimumsMonthly = input.creditCards.reduce((sum, cc) => {
    const bal = parseFloat(cc.balance) || 0;
    return sum + (bal > 0 ? Math.min(bal, Math.max(25, bal * 0.03)) : 0);
  }, 0);
  const debtPaymentsMonthly = loanMinimumsMonthly + ccMinimumsMonthly;

  const totalMonthlyExpenses =
    housingMonthly + recurringBillsMonthly + variableSpendingMonthly + debtPaymentsMonthly;

  const monthlyNetCashFlow = effectiveIncomeUsed - totalMonthlyExpenses;
  const isDeficit = monthlyNetCashFlow < 0;
  const monthlyDeficitAmount = Math.max(0, -monthlyNetCashFlow);
  const monthlySurplusAmount = Math.max(0, monthlyNetCashFlow);
  const annualNetCashFlow = monthlyNetCashFlow * 12;
  const savingsRate =
    effectiveIncomeUsed > 0 ? (monthlyNetCashFlow / effectiveIncomeUsed) * 100 : 0;

  const liquidSavings = input.liquidSavings ?? 0;
  const deficitRunwayMonths =
    isDeficit && monthlyDeficitAmount > 0 ? liquidSavings / monthlyDeficitAmount : null;

  const catMap: Record<string, number> = {};
  const addCat = (cat: string, amt: number) => {
    if (amt <= 0) return;
    catMap[cat] = (catMap[cat] || 0) + amt;
  };

  addCat('Housing', housingMonthly);
  input.recurringBills.forEach((b) => addCat(b.category || 'Other', getRecurringBillMonthlyAmount(b)));
  scopedTransactions.forEach((t) =>
    addCat(t.category || 'Other', (parseFloat(t.amount) || 0) / allMonthDivisor)
  );
  addCat('Debt Payments', debtPaymentsMonthly);

  const categoryTotals = Object.entries(catMap)
    .map(([category, amount]) => ({
      category,
      amount,
      share: totalMonthlyExpenses > 0 ? (amount / totalMonthlyExpenses) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const essentialBills = input.recurringBills
    .filter((b) => b.essential)
    .reduce((s, b) => s + getRecurringBillMonthlyAmount(b), 0);
  const discretionaryBills = recurringBillsMonthly - essentialBills;
  const essentialMonthly = housingMonthly + debtPaymentsMonthly + essentialBills;
  const discretionaryMonthly = discretionaryBills + variableSpendingMonthly;

  return {
    monthKey,
    grossMonthlyIncome,
    estimatedMonthlyTax,
    netMonthlyIncome,
    effectiveIncomeUsed,
    housingMonthly,
    recurringBillsMonthly,
    variableSpendingMonthly,
    debtPaymentsMonthly,
    loanMinimumsMonthly,
    ccMinimumsMonthly,
    totalMonthlyExpenses,
    monthlyNetCashFlow,
    isDeficit,
    monthlyDeficitAmount,
    monthlySurplusAmount,
    annualNetCashFlow,
    savingsRate,
    deficitRunwayMonths,
    categoryTotals,
    essentialMonthly,
    discretionaryMonthly,
  };
}

export function getMonthlyExpenses(
  transactions: TransactionItem[],
  mortgages: MortgageItem[],
  debts: DebtItem[],
  creditCards: CreditCardItem[],
  budgets: BudgetLimitItem[],
  recurringBills: RecurringBillItem[] = []
): {
  livingExpenses: number;
  mortgagePayments: number;
  debtPayments: number;
  totalMonthlyOutflow: number;
} {
  const mortgagePayments = mortgages.reduce(
    (sum, m) => sum + getPropertyMonthlyExpenses(m).totalMonthly,
    0
  );
  const loanMinimums = debts.reduce((sum, d) => sum + (parseFloat(d.minimum_payment) || 0), 0);
  const ccMinimums = creditCards.reduce((sum, cc) => {
    const bal = parseFloat(cc.balance) || 0;
    return sum + (bal > 0 ? Math.min(bal, Math.max(25, bal * 0.03)) : 0);
  }, 0);

  const monthKey = getYearMonthKey();
  const txTotal = transactions
    .filter((t) => (t.date || '').slice(0, 7) === monthKey)
    .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
  const billsTotal = recurringBills.reduce((s, b) => s + getRecurringBillMonthlyAmount(b), 0);
  const nonHousingBudget = budgets
    .filter((b) => b.category !== 'Housing')
    .reduce((sum, b) => sum + (parseFloat(b.limit) || 0), 0);

  const livingExpenses =
    billsTotal > 0 || txTotal > 0 ? billsTotal + txTotal : nonHousingBudget;

  const debtPayments = loanMinimums + ccMinimums;
  return {
    livingExpenses,
    mortgagePayments,
    debtPayments,
    totalMonthlyOutflow: livingExpenses + mortgagePayments + debtPayments,
  };
}

export interface UpcomingBillItem {
  bill: RecurringBillItem;
  dueDay: number;
  nextDueDateISO: string;
  nextDueLabel: string;
  daysUntilDue: number;
  monthlyEquivalent: number;
}

export function getUpcomingRecurringBills(
  bills: RecurringBillItem[],
  referenceDate: Date = new Date()
): UpcomingBillItem[] {
  const refMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  return bills
    .map((bill) => {
      const rawDay = parseInt(bill.dueDay || '1', 10);
      const dueDay = Number.isFinite(rawDay) ? Math.max(1, Math.min(31, rawDay)) : 1;

      let year = refMidnight.getFullYear();
      let month0 = refMidnight.getMonth();
      const maxDayThisMonth = new Date(year, month0 + 1, 0).getDate();
      let candidate = new Date(year, month0, Math.min(dueDay, maxDayThisMonth));

      if (candidate.getTime() < refMidnight.getTime()) {
        month0 += 1;
        if (month0 > 11) {
          month0 = 0;
          year += 1;
        }
        const maxDayNextMonth = new Date(year, month0 + 1, 0).getDate();
        candidate = new Date(year, month0, Math.min(dueDay, maxDayNextMonth));
      }

      const daysUntilDue = Math.max(
        0,
        Math.round((candidate.getTime() - refMidnight.getTime()) / 86400000)
      );
      const nextDueDateISO = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(candidate.getDate()).padStart(2, '0')}`;
      const nextDueLabel = `${SHORT_MONTHS[candidate.getMonth()]} ${candidate.getDate()}`;

      return {
        bill,
        dueDay,
        nextDueDateISO,
        nextDueLabel,
        daysUntilDue,
        monthlyEquivalent: getRecurringBillMonthlyAmount(bill),
      };
    })
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

export interface UpcomingMortgageRenewal {
  mortgage: MortgageItem;
  renewalDateISO: string;
  renewalLabel: string;
  daysToRenewal: number;
  monthsToRenewal: number;
  isWithin180Days: boolean;
  liveBalance: number;
  balanceAtRenewal: number;
  effectiveRate: number;
}

export function getUpcomingMortgageRenewals(
  mortgages: MortgageItem[],
  rateOptions?: VariableRateOptions,
  referenceDate: Date = new Date()
): UpcomingMortgageRenewal[] {
  const refMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  return mortgages
    .map((m) => {
      const parsed = parseLocalDate(m.renewalDate);
      const snap = getMortgageSnapshotAsOf(m, referenceDate, rateOptions);
      if (!parsed) return null;
      const daysToRenewal = Math.round((parsed.getTime() - refMidnight.getTime()) / 86400000);
      const monthsToRenewal = Math.max(0, Math.round(daysToRenewal / 30.4375));
      return {
        mortgage: m,
        renewalDateISO: m.renewalDate,
        renewalLabel: `${SHORT_MONTHS[parsed.getMonth()]} ${parsed.getDate()}, ${parsed.getFullYear()}`,
        daysToRenewal,
        monthsToRenewal,
        isWithin180Days: daysToRenewal >= 0 && daysToRenewal <= 180,
        liveBalance: snap.liveBalance,
        balanceAtRenewal: snap.balanceAtRenewal || snap.liveBalance,
        effectiveRate: snap.effectiveInterestRate,
      };
    })
    .filter((x): x is UpcomingMortgageRenewal => x !== null)
    .sort((a, b) => a.daysToRenewal - b.daysToRenewal);
}

export interface ForwardProjectionPoint {
  month: string;
  netWorth: number;
  cashDelta: number;
  principalPaid: number;
}

export function buildTwelveMonthProjection(
  netWorthToday: number,
  monthlyNetCashFlow: number,
  mortgages: MortgageItem[],
  rateOptions?: VariableRateOptions,
  referenceDate: Date = new Date(),
  debts: DebtItem[] = [],
  creditCards: CreditCardItem[] = []
): ForwardProjectionPoint[] {
  const schedules = mortgages.map((m) => {
    const snap = getMortgageSnapshotAsOf(m, referenceDate, rateOptions);
    return { snap };
  });

  // Track declining non-mortgage debt balances so principal reduction in minimum payments
  // is credited back to Net Worth rather than treated as a 100% expense loss.
  const debtStates = [
    ...debts.map((d) => ({
      bal: Math.max(0, parseFloat(d.balance) || 0),
      rate: Math.max(0, parseFloat(d.interest_rate) || 0) / 100 / 12,
      minPay: Math.max(0, parseFloat(d.minimum_payment) || 0),
      isCard: false,
    })),
    ...creditCards.map((c) => ({
      bal: Math.max(0, parseFloat(c.balance) || 0),
      rate: Math.max(0, parseFloat(c.apr) || 0) / 100 / 12,
      minPay: 0,
      isCard: true,
    })),
  ];

  const points: ForwardProjectionPoint[] = [];
  let runningNetWorth = netWorthToday;
  let runningCash = 0;
  let runningPrincipal = 0;

  let year = referenceDate.getFullYear();
  let month1 = referenceDate.getMonth() + 1;

  for (let step = 0; step < 12; step++) {
    const ymKey = `${year}-${String(month1).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS[month1 - 1]} '${String(year).slice(2)}`;

    if (step > 0) {
      let monthPrincipal = 0;
      for (const { snap } of schedules) {
        const row = snap.schedule.find((r) => r.dateISO.startsWith(ymKey));
        if (row) monthPrincipal += row.principalPaid;
      }
      for (const ds of debtStates) {
        if (ds.bal <= 0.01) continue;
        const intr = ds.bal * ds.rate;
        const pmt = ds.isCard
          ? Math.min(ds.bal + intr, Math.max(25, ds.bal * 0.03))
          : Math.min(ds.bal + intr, ds.minPay);
        const prin = Math.max(0, pmt - intr);
        ds.bal = Math.max(0, ds.bal - prin);
        monthPrincipal += prin;
      }
      runningCash += monthlyNetCashFlow;
      runningPrincipal += monthPrincipal;
      runningNetWorth = netWorthToday + runningCash + runningPrincipal;
    }

    points.push({
      month: label,
      netWorth: Math.round(runningNetWorth),
      cashDelta: Math.round(runningCash),
      principalPaid: Math.round(runningPrincipal),
    });

    month1 += 1;
    if (month1 > 12) {
      month1 = 1;
      year += 1;
    }
  }

  return points;
}

const STATEMENT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  Housing: ['rent', 'mortgage', 'lease', 'home depot', 'lowes', 'ikea', 'apartments', 'storage', 'property tax', 'hoa', 'condo'],
  'Childcare & Family': ['daycare', 'childcare', 'school', 'tuition', 'kids', 'baby', 'toy', 'camp', 'preschool'],
  Insurance: ['insurance', 'geico', 'intact', 'aviva', 'allstate', 'manulife', 'sun life'],
  Utilities: ['electric', 'water', 'internet', 'verizon', 'rogers', 'bell', 'telus', 'comcast', 'at&t', 'hydro', 'utility', 'enbridge'],
  Transportation: ['uber', 'lyft', 'gas', 'shell', 'exxon', 'chevron', 'parking', 'transit', 'train', 'bus', 'airline', 'esso', 'petro'],
  Food: ['restaurant', 'cafe', 'grocery', 'whole foods', 'starbucks', 'mcdonald', 'subway', 'doordash', 'ubereats', 'costco', 'walmart', 'tim hortons', 'loblaws', 'metro', 'pizza'],
  Healthcare: ['pharmacy', 'cvs', 'walgreens', 'shoppers drug', 'doctor', 'hospital', 'medical', 'dental', 'clinic', 'gym'],
  Entertainment: ['netflix', 'spotify', 'cinema', 'movie', 'game', 'hulu', 'disney', 'steam', 'concert', 'theater'],
  Shopping: ['amazon', 'target', 'best buy', 'nike', 'apple', 'ebay', 'etsy', 'zara', 'sephora', 'indigo'],
};

export function categorizeStatementDescription(description: string): string {
  const desc = description.toLowerCase();
  for (const [cat, keywords] of Object.entries(STATEMENT_CATEGORY_KEYWORDS)) {
    if (keywords.some((k) => desc.includes(k))) return cat;
  }
  return 'Other';
}

export function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function normalizeStatementDate(rawDate: string): string {
  const s = (rawDate || '').trim();
  const fallback = new Date().toISOString().split('T')[0];
  if (!s) return fallback;

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  // YYYY/MM/DD
  const ymdSlash = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
  }

  // MM/DD/YYYY or MM-DD-YYYY (or 2-digit year)
  const mdy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (mdy) {
    let year = parseInt(mdy[3], 10);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const p1 = parseInt(mdy[1], 10);
    const p2 = parseInt(mdy[2], 10);
    const month = p1 > 12 ? p2 : p1;
    const day = p1 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Natural dates like "Dec 15, 2026" or "15-Dec-2026"
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return fallback;
}

export function parseCsvRecords(text: string): TransactionItem[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/^"|"$/g, ''));
  const foundDate = headers.findIndex((h) => h.includes('date') || h.includes('day') || h.includes('posted'));
  const dateIdx = foundDate >= 0 ? foundDate : 0;

  const foundDebit = headers.findIndex(
    (h, idx) => idx !== dateIdx && (h.includes('debit') || h.includes('withdrawal') || h.includes('charge'))
  );
  const foundAmt = headers.findIndex(
    (h, idx) =>
      idx !== dateIdx &&
      (h.includes('amount') || h.includes('amt') || h.includes('price') || h.includes('total') || h.includes('value'))
  );
  const amtIdx = foundDebit >= 0 ? foundDebit : foundAmt >= 0 ? foundAmt : headers.length - 1;

  const foundDesc = headers.findIndex(
    (h, idx) =>
      idx !== dateIdx &&
      idx !== amtIdx &&
      (h.includes('desc') || h.includes('merchant') || h.includes('payee') || h.includes('memo') || h.includes('name'))
  );
  const descIdx = foundDesc >= 0 ? foundDesc : headers.length > 1 ? (dateIdx === 1 ? 0 : 1) : 0;

  const rawRows: { date: string; desc: string; amt: number }[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length <= Math.max(dateIdx, descIdx, amtIdx)) continue;
    const originalAmt = (cols[amtIdx] || '').trim();
    const isParenNeg = originalAmt.startsWith('(') && originalAmt.endsWith(')');
    const isTrailingNeg = originalAmt.endsWith('-');
    const isCr = /\bCR\b/i.test(originalAmt);
    const hasLeadingNeg = originalAmt.startsWith('-');
    const cleaned = originalAmt.replace(/[^\d.]/g, '');
    if (!cleaned || cleaned === '.') continue;
    let amt = parseFloat(cleaned);
    if (!Number.isFinite(amt) || amt === 0) continue;
    if (isParenNeg || isTrailingNeg || isCr || hasLeadingNeg) amt = -Math.abs(amt);

    const desc = (cols[descIdx] || '').trim().slice(0, 300) || 'Transaction';
    const descLower = desc.toLowerCase();
    const isCardPayment =
      [
        'payment - thank you',
        'payment thank you',
        'thank you - payment',
        'credit card payment',
        'credit card pmnt',
        'online pmt',
        'autopay',
        'auto pay',
        'paiement merci',
        'transfer from chequing',
        'transfer from savings',
        'direct deposit',
      ].some((k) => descLower.includes(k)) ||
      ['payment', 'online payment', 'mobile payment', 'paiement'].includes(descLower);
    if (isCardPayment) continue;

    rawRows.push({
      date: normalizeStatementDate(cols[dateIdx] || ''),
      desc,
      amt,
    });
  }

  // Detect sign convention: some banks export purchases as negative numbers (-45.20), others as positive (+45.20)
  const negCount = rawRows.filter((r) => r.amt < 0).length;
  const posCount = rawRows.filter((r) => r.amt > 0).length;
  const purchasesAreNegative = negCount > posCount;

  const txs: TransactionItem[] = [];
  rawRows.forEach((r, idx) => {
    // Filter out refunds/credits on mixed-sign exports
    if (purchasesAreNegative && r.amt > 0 && negCount > 0) return;
    if (!purchasesAreNegative && r.amt < 0 && posCount > 0) return;

    txs.push({
      id: `local-${Date.now()}-${idx}`,
      date: r.date,
      description: r.desc,
      amount: Math.abs(r.amt).toFixed(2),
      category: categorizeStatementDescription(r.desc),
    });
  });

  return txs;
}

export interface PropertyUseBreakdown {
  count: number;
  totalBalance: number;
  mortgagePI: number;
  otherExpenses: number;
  grossCostMonthly: number;
  principalBuiltMonthly: number;
  interestCostMonthly: number;
}

export interface HouseholdHomeCarryingCost {
  propertyCount: number;
  mortgagePI: number;
  principalBuiltMonthly: number;
  interestCostMonthly: number;
  propertyTaxMonthly: number;
  insuranceMonthly: number;
  hoaMonthly: number;
  otherHomeExpensesMonthly: number;
  grossCarryingCostMonthly: number;
  rentalIncomeMonthly: number;
  rentalStreams: { id: string; name: string; monthlyAmount: number }[];
  netCarryingCostMonthly: number;
  economicCostMonthly: number;
  primary: PropertyUseBreakdown;
  rental: PropertyUseBreakdown & {
    rentalIncomeMonthly: number;
    netCashFlowMonthly: number;
  };
}

export function getPropertyUse(m: MortgageItem): 'primary' | 'rental' {
  if (m.propertyUse === 'rental' || m.propertyUse === 'primary') {
    return m.propertyUse;
  }
  const label = `${m.name || ''} ${m.address || ''}`.toLowerCase();
  if (label.includes('rental') || label.includes('investment') || label.includes('tenant')) {
    return 'rental';
  }
  return 'primary';
}

/**
 * Computes the household's monthly cost basis for carrying all homes:
 * Mortgage P&I + Other Home Expenses (Property Tax, Insurance, HOA) minus Rental Income,
 * plus separate Primary Residence vs. Rental Property breakdowns.
 */
export function getHouseholdHomeCarryingCost(
  mortgages: MortgageItem[],
  income: IncomeItem[],
  defaultTaxRate = 25,
  useNetIncome = true,
  rateOptions?: VariableRateOptions
): HouseholdHomeCarryingCost {
  let mortgagePI = 0;
  let principalBuiltMonthly = 0;
  let interestCostMonthly = 0;
  let propertyTaxMonthly = 0;
  let insuranceMonthly = 0;
  let hoaMonthly = 0;

  const primary: PropertyUseBreakdown = {
    count: 0,
    totalBalance: 0,
    mortgagePI: 0,
    otherExpenses: 0,
    grossCostMonthly: 0,
    principalBuiltMonthly: 0,
    interestCostMonthly: 0,
  };

  const rentalBase: PropertyUseBreakdown = {
    count: 0,
    totalBalance: 0,
    mortgagePI: 0,
    otherExpenses: 0,
    grossCostMonthly: 0,
    principalBuiltMonthly: 0,
    interestCostMonthly: 0,
  };

  for (const m of mortgages) {
    const exp = getPropertyMonthlyExpenses(m, rateOptions);
    const snap = getMortgageSnapshotAsOf(m, new Date(), rateOptions);
    const otherExp = exp.propertyTax + exp.insurance + exp.hoa;

    mortgagePI += exp.mortgage;
    propertyTaxMonthly += exp.propertyTax;
    insuranceMonthly += exp.insurance;
    hoaMonthly += exp.hoa;
    principalBuiltMonthly += snap.currentMonthPrincipal;
    interestCostMonthly += snap.currentMonthInterest;

    const bucket = getPropertyUse(m) === 'rental' ? rentalBase : primary;
    bucket.count += 1;
    bucket.totalBalance += snap.liveBalance;
    bucket.mortgagePI += exp.mortgage;
    bucket.otherExpenses += otherExp;
    bucket.grossCostMonthly += exp.mortgage + otherExp;
    bucket.principalBuiltMonthly += snap.currentMonthPrincipal;
    bucket.interestCostMonthly += snap.currentMonthInterest;
  }

  const otherHomeExpensesMonthly = propertyTaxMonthly + insuranceMonthly + hoaMonthly;
  const grossCarryingCostMonthly = mortgagePI + otherHomeExpensesMonthly;

  const rentalStreams = income
    .filter((inc) => inc.source_type === 'rental')
    .map((inc) => {
      const b = getIncomeItemTaxBreakdown(inc, defaultTaxRate, useNetIncome);
      return {
        id: inc.id,
        name: inc.source_name || 'Rental Income',
        monthlyAmount: b.effectiveMonthly,
      };
    });

  const rentalIncomeMonthly = rentalStreams.reduce((s, r) => s + r.monthlyAmount, 0);
  const netCarryingCostMonthly = grossCarryingCostMonthly - rentalIncomeMonthly;
  const economicCostMonthly = netCarryingCostMonthly - principalBuiltMonthly;

  return {
    propertyCount: mortgages.length,
    mortgagePI,
    principalBuiltMonthly,
    interestCostMonthly,
    propertyTaxMonthly,
    insuranceMonthly,
    hoaMonthly,
    otherHomeExpensesMonthly,
    grossCarryingCostMonthly,
    rentalIncomeMonthly,
    rentalStreams,
    netCarryingCostMonthly,
    economicCostMonthly,
    primary,
    rental: {
      ...rentalBase,
      rentalIncomeMonthly,
      netCashFlowMonthly: rentalIncomeMonthly - rentalBase.grossCostMonthly,
    },
  };
}
