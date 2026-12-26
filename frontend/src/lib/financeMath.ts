import type { IncomeItem, TransactionItem, MortgageItem, DebtItem, BudgetLimitItem, CreditCardItem } from '../context/FinanceContext';

export const CURRENCY_SYMBOLS: Record<string, string> = {
  CAD: '$',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function formatMoney(amount: number, currency = 'CAD', maximumFractionDigits = 0): string {
  const symbol = CURRENCY_SYMBOLS[currency] || '$';
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: maximumFractionDigits,
    maximumFractionDigits,
  });
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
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

export function getPropertyMonthlyExpenses(m: MortgageItem): {
  mortgage: number;
  propertyTax: number;
  insurance: number;
  hoa: number;
  totalMonthly: number;
  totalAnnual: number;
} {
  const mortgage = parseFloat(m.monthlyPayment || '0') || 0;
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

export function getMonthlyExpenses(
  transactions: TransactionItem[],
  mortgages: MortgageItem[],
  debts: DebtItem[],
  creditCards: CreditCardItem[],
  budgets: BudgetLimitItem[]
): {
  livingExpenses: number;
  mortgagePayments: number;
  debtPayments: number;
  totalMonthlyOutflow: number;
} {
  const mortgagePayments = mortgages.reduce((sum, m) => sum + getPropertyMonthlyExpenses(m).totalMonthly, 0);
  const loanMinimums = debts.reduce((sum, d) => sum + (parseFloat(d.minimum_payment) || 0), 0);
  // Estimate 3% minimum payment on carrying credit card balances
  const ccMinimums = creditCards.reduce((sum, cc) => {
    const bal = parseFloat(cc.balance) || 0;
    return sum + (bal > 0 ? Math.max(25, bal * 0.03) : 0);
  }, 0);

  const txTotal = transactions.reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
  const nonHousingBudget = budgets
    .filter((b) => b.category !== 'Housing')
    .reduce((sum, b) => sum + (parseFloat(b.limit) || 0), 0);

  // Use actual logged transactions if substantial, otherwise fall back to non-housing budget baseline
  const livingExpenses = txTotal > 0 ? Math.max(txTotal, nonHousingBudget * 0.65) : nonHousingBudget;

  const debtPayments = loanMinimums + ccMinimums;
  return {
    livingExpenses,
    mortgagePayments,
    debtPayments,
    totalMonthlyOutflow: livingExpenses + mortgagePayments + debtPayments,
  };
}

/**
 * Canadian fixed-rate mortgages compound semi-annually by law;
 * variable-rate mortgages typically compound monthly.
 */
export function getEffectiveMonthlyRate(annualRatePercent: number, loanType: 'fixed' | 'variable' | 'heloc' = 'fixed'): number {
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
  return (principal * monthlyRate * Math.pow(1 + monthlyRate, termMonths)) / (Math.pow(1 + monthlyRate, termMonths) - 1);
}
