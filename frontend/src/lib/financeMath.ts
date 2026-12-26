import type {
  IncomeItem,
  TransactionItem,
  MortgageItem,
  DebtItem,
  BudgetLimitItem,
  CreditCardItem,
  RecurringBillItem,
} from '../context/FinanceContext';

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

export function getMonthlyIncome(income: IncomeItem[]): number {
  return income.reduce((sum, inc) => {
    const amount = parseFloat(inc.amount) || 0;
    switch (inc.frequency) {
      case 'weekly':
        return sum + amount * 4.3333;
      case 'biweekly':
        return sum + amount * 2.1667;
      case 'quarterly':
        return sum + amount / 3;
      case 'yearly':
        return sum + amount / 12;
      default:
        return sum + amount;
    }
  }, 0);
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

export function getPropertyMonthlyExpenses(m: MortgageItem): {
  mortgage: number;
  propertyTax: number;
  insurance: number;
  hoa: number;
  totalMonthly: number;
  totalAnnual: number;
} {
  const baseMortgage = parseFloat(m.monthlyPayment || '0') || 0;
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
  annualLumpSum = 0
): AmortizationMonthRow[] {
  const anchor = getMortgageAnchor(mortgage);
  let balance = anchor.openingBalance;
  if (balance <= 0) return [];

  const propertyValue = parseFloat(mortgage.propertyValue || '0') || balance;
  const rate = parseFloat(mortgage.interestRate || '0') || 0;
  const monthlyRate = getEffectiveMonthlyRate(rate, mortgage.loanType);
  const termMonths = Math.max(1, parseInt(mortgage.termMonths || '300', 10) || 300);

  const baseMonthly =
    parseFloat(mortgage.monthlyPayment || '0') ||
    calculateMortgagePayment(balance, rate, termMonths, mortgage.loanType);

  const effectiveMonthlyPayment =
    mortgage.paymentFrequency === 'accelerated' ? baseMonthly * (13 / 12) : baseMonthly;

  const rows: AmortizationMonthRow[] = [];
  let cumulativePrincipal = 0;
  let cumulativeInterest = 0;

  let year = anchor.year;
  let month = anchor.month;

  for (let monthIndex = 1; monthIndex <= 480 && balance > 0.01; monthIndex++) {
    const openingBalance = balance;
    const interestPaid = openingBalance * monthlyRate;
    const scheduledPay =
      effectiveMonthlyPayment + extraMonthly + (monthIndex % 12 === 0 ? annualLumpSum : 0);

    const dateISO = `${year}-${String(month).padStart(2, '0')}-01`;
    const label = formatMonthLabel(year, month);

    if (scheduledPay <= interestPaid) {
      // Negative amortization guard — record single row and stop safely
      cumulativeInterest += interestPaid;
      rows.push({
        monthIndex,
        dateISO,
        label,
        year,
        openingBalance,
        payment: scheduledPay,
        principalPaid: 0,
        interestPaid,
        closingBalance: openingBalance,
        cumulativePrincipal,
        cumulativeInterest,
        equity: Math.max(0, propertyValue - openingBalance),
        ltv: propertyValue > 0 ? (openingBalance / propertyValue) * 100 : 0,
      });
      break;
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
  schedule: AmortizationMonthRow[];
}

export function getMortgageSnapshotAsOf(
  mortgage: MortgageItem,
  asOfDate: Date = new Date()
): MortgageLiveSnapshot {
  const anchor = getMortgageAnchor(mortgage);
  const schedule = buildMortgageAmortizationSchedule(mortgage);
  const propertyValue = parseFloat(mortgage.propertyValue || '0') || anchor.openingBalance;
  const asOfMonthKey = getYearMonthKey(asOfDate);
  const asOfLabel = formatMonthLabel(asOfDate.getFullYear(), asOfDate.getMonth() + 1);
  const renewalYM = parseYearMonth(mortgage.renewalDate);
  const renewalKey = renewalYM
    ? `${renewalYM.year}-${String(renewalYM.month).padStart(2, '0')}`
    : null;

  const renewalRow = renewalKey
    ? schedule.find((r) => r.dateISO.startsWith(renewalKey))
    : undefined;
  const balanceAtRenewal = renewalRow ? renewalRow.closingBalance : 0;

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
      schedule,
    };
  }

  if (asOfMonthKey > lastKey) {
    return {
      liveBalance: 0,
      originalBalance: anchor.openingBalance,
      propertyValue,
      monthsElapsed: schedule.length,
      remainingMonths: 0,
      totalScheduledMonths: schedule.length,
      currentMonthPayment: 0,
      currentMonthPrincipal: 0,
      currentMonthInterest: 0,
      principalPaidToDate: lastRow.cumulativePrincipal,
      interestPaidToDate: lastRow.cumulativeInterest,
      equityToday: propertyValue,
      ltvToday: 0,
      payoffDateLabel: lastRow.label,
      balanceAtRenewal: 0,
      asOfLabel,
      asOfMonthKey,
      anchorSource: anchor.source,
      schedule,
    };
  }

  let matched = schedule.find((r) => r.dateISO.startsWith(asOfMonthKey));
  if (!matched) {
    matched = [...schedule].reverse().find((r) => r.dateISO.slice(0, 7) <= asOfMonthKey) || schedule[0];
  }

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
    payoffDateLabel: lastRow.label,
    balanceAtRenewal,
    asOfLabel: matched.label,
    asOfMonthKey: matched.dateISO.slice(0, 7),
    anchorSource: anchor.source,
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
  const grossMonthlyIncome = getMonthlyIncome(input.income);
  const clampedTax = Math.max(0, Math.min(60, input.effectiveTaxRate));
  const estimatedMonthlyTax = input.useNetIncome
    ? grossMonthlyIncome * (clampedTax / 100)
    : 0;
  const netMonthlyIncome = grossMonthlyIncome - estimatedMonthlyTax;
  const effectiveIncomeUsed = input.useNetIncome ? netMonthlyIncome : grossMonthlyIncome;

  const housingMonthly = input.mortgages.reduce(
    (sum, m) => sum + getPropertyMonthlyExpenses(m).totalMonthly,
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

  const variableSpendingMonthly = scopedTransactions.reduce(
    (sum, t) => sum + (parseFloat(t.amount) || 0),
    0
  );

  const loanMinimumsMonthly = input.debts.reduce(
    (sum, d) => sum + (parseFloat(d.minimum_payment) || 0),
    0
  );
  const ccMinimumsMonthly = input.creditCards.reduce((sum, cc) => {
    const bal = parseFloat(cc.balance) || 0;
    return sum + (bal > 0 ? Math.max(25, bal * 0.03) : 0);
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
  scopedTransactions.forEach((t) => addCat(t.category || 'Other', parseFloat(t.amount) || 0));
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
    return sum + (bal > 0 ? Math.max(25, bal * 0.03) : 0);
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
