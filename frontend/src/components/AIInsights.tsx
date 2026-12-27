import React, { useState, useMemo } from 'react';
import {
  Lightbulb,
  TrendingDown,
  TrendingUp,
  AlertCircle,
  ArrowRight,
  Wallet,
  ShieldCheck,
  Zap,
  Sliders,
  RotateCcw,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getRecurringBillMonthlyAmount,
  getHouseholdHomeCarryingCost,
  getYearMonthKey,
  formatMoney,
} from '../lib/financeMath';
import type { Page } from '../types';

interface AIInsightsProps {
  onNavigate?: (page: Page) => void;
}

interface Suggestion {
  id: string;
  type: 'success' | 'warning' | 'info' | 'critical';
  category: 'mortgage' | 'debt' | 'savings' | 'investment' | 'tax';
  title: string;
  description: string;
  impact: string;
  action: string;
  targetPage: Page;
  icon: any;
  steps?: string[];
  breakdown?: { label: string; value: string; highlight?: boolean }[];
  lenderTip?: string;
}

const AIInsights: React.FC<AIInsightsProps> = ({ onNavigate }) => {
  const {
    investments,
    income,
    creditCards,
    debts,
    mortgages,
    recurringBills,
    transactions,
    budgets,
    preferences,
    canadaRates,
    rateShockBps,
  } = useFinance();

  const currency = preferences.currency;
  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  // Interactive What-If Lab Sliders
  const [incomeDelta, setIncomeDelta] = useState(0);
  const [expenseCut, setExpenseCut] = useState(0);
  const [rateDeltaBps, setRateDeltaBps] = useState(0);

  const liquidSavings = useMemo(
    () =>
      investments
        .filter((i) => i.type === 'savings')
        .reduce((s, i) => s + (parseFloat(i.value) || 0), 0),
    [investments]
  );

  const cashFlow = useMemo(
    () =>
      calculateFamilyCashFlow({
        income,
        mortgages,
        recurringBills,
        transactions,
        debts,
        creditCards,
        effectiveTaxRate: preferences.effectiveTaxRate,
        useNetIncome: preferences.useNetIncome,
        liquidSavings,
        rateOptions,
      }),
    [
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      liquidSavings,
      rateOptions,
    ]
  );

  const whatIfCashFlow = useMemo(
    () =>
      calculateFamilyCashFlow({
        income,
        mortgages,
        recurringBills,
        transactions,
        debts,
        creditCards,
        effectiveTaxRate: preferences.effectiveTaxRate,
        useNetIncome: preferences.useNetIncome,
        liquidSavings,
        rateOptions: {
          bocRates: canadaRates,
          rateShockBps: rateShockBps + rateDeltaBps,
        },
      }),
    [
      income,
      mortgages,
      recurringBills,
      transactions,
      debts,
      creditCards,
      preferences.effectiveTaxRate,
      preferences.useNetIncome,
      liquidSavings,
      canadaRates,
      rateShockBps,
      rateDeltaBps,
    ]
  );

  const simulatedIncome = Math.max(0, whatIfCashFlow.effectiveIncomeUsed + incomeDelta);
  const simulatedExpenses = Math.max(0, whatIfCashFlow.totalMonthlyExpenses - expenseCut);
  const simulatedNet = simulatedIncome - simulatedExpenses;
  const simulatedSavingsRate = simulatedIncome > 0 ? (simulatedNet / simulatedIncome) * 100 : 0;
  const netDeltaVsCurrent = simulatedNet - cashFlow.monthlyNetCashFlow;

  const homeCarrying = useMemo(
    () =>
      getHouseholdHomeCarryingCost(
        mortgages,
        income,
        preferences.effectiveTaxRate,
        preferences.useNetIncome,
        rateOptions
      ),
    [mortgages, income, preferences.effectiveTaxRate, preferences.useNetIncome, rateOptions]
  );

  const suggestions = useMemo<Suggestion[]>(() => {
    const list: Suggestion[] = [];

    // 0. Priority Alert: Family Monthly Deficit
    if (cashFlow.isDeficit) {
      list.push({
        id: 'family-monthly-deficit',
        type: 'critical',
        category: 'savings',
        title: `Action Needed: Monthly Deficit of -${formatMoney(cashFlow.monthlyDeficitAmount, currency)}`,
        description: `Your total monthly family outflows (${formatMoney(cashFlow.totalMonthlyExpenses, currency)}) exceed your ${
          preferences.useNetIncome ? 'after-tax take-home income' : 'gross income'
        } (${formatMoney(cashFlow.effectiveIncomeUsed, currency)}). Annual shortfall: -${formatMoney(
          cashFlow.monthlyDeficitAmount * 12,
          currency
        )}.`,
        impact:
          cashFlow.deficitRunwayMonths !== null
            ? `Runway: ~${cashFlow.deficitRunwayMonths.toFixed(1)} mo`
            : `-${formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo`,
        action: 'Open Full Family Report',
        targetPage: 'summary',
        icon: AlertCircle,
      });
    }

    // 1. Mortgage Refinance / Renewal Suggestion (Using live BoC-adjusted balance & rate)
    const benchmarkFixed = Math.max(3.75, Number((canadaRates.policyRate + 1.6).toFixed(2)));
    mortgages.forEach((m) => {
      const snap = getMortgageSnapshotAsOf(m, new Date(), rateOptions);
      const currentRate = snap.effectiveInterestRate || parseFloat(m.interestRate) || 0;
      const balance = snap.liveBalance;
      if (balance <= 0) return;

      const termMonths = snap.remainingMonths || parseInt(m.termMonths, 10) || 300;
      const renewalDate = m.renewalDate ? new Date(m.renewalDate) : null;
      const monthsToRenewal = renewalDate
        ? Math.max(0, Math.round((renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30)))
        : 99;

      if (currentRate > benchmarkFixed + 0.5) {
        const monthlySavings = (balance * (currentRate - benchmarkFixed)) / 100 / 12;
        const yearlySavings = monthlySavings * 12;
        const remainingMonths = Math.min(termMonths, 60);
        const totalInterestSaved = monthlySavings * remainingMonths;
        const estClosingCosts = 1500;
        const rateGap = (currentRate - benchmarkFixed).toFixed(2);

        if (monthsToRenewal >= 6) {
          const estimatedPenalty = Math.round(balance * (m.loanType === 'variable' ? 0.0125 : 0.025));
          const breakEvenMo = monthlySavings > 0 ? Math.ceil((estClosingCosts + estimatedPenalty) / monthlySavings) : 99;
          list.push({
            id: `mortgage-${m.id}`,
            type: 'warning',
            category: 'mortgage',
            title: `Refinance Check: ${m.name}`,
            description: `Effective rate of ${currentRate.toFixed(2)}% is ${rateGap}% above current benchmark (~${benchmarkFixed.toFixed(
              2
            )}%). With ${monthsToRenewal} months until renewal, weigh the estimated ${formatMoney(
              estimatedPenalty,
              currency
            )} penalty against savings.`,
            impact: `~${formatMoney(monthlySavings, currency)}/mo · ${formatMoney(yearlySavings, currency)}/yr`,
            action: 'Inspect in Mortgage Analyzer',
            targetPage: 'mortgage',
            icon: TrendingDown,
            steps: [
              'Request a payout statement to confirm your exact 3-month interest or IRD penalty.',
              `Ask your current lender about a blend-and-extend near ${benchmarkFixed.toFixed(2)}% to waive penalties.`,
              `Verify break-even (~${breakEvenMo} months) fits your timeline for keeping this property.`,
            ],
            breakdown: [
              { label: 'Effective Rate', value: `${currentRate.toFixed(2)}%` },
              { label: 'Benchmark Rate', value: `${benchmarkFixed.toFixed(2)}%` },
              { label: 'Est. Monthly Savings', value: formatMoney(monthlySavings, currency), highlight: true },
              { label: 'Est. Penalty + Legal', value: formatMoney(estimatedPenalty + estClosingCosts, currency) },
              { label: 'Break-Even', value: `~${breakEvenMo} months` },
              {
                label: '5-Yr Net Benefit',
                value: formatMoney(totalInterestSaved - estClosingCosts - estimatedPenalty, currency),
                highlight: totalInterestSaved > estClosingCosts + estimatedPenalty,
              },
            ],
          });
        } else {
          list.push({
            id: `mortgage-${m.id}`,
            type: 'critical',
            category: 'mortgage',
            title: `Renewal Window Open: ${m.name}`,
            description: `Renews in ${monthsToRenewal} months at ${currentRate.toFixed(
              2
            )}%. You can lock a 120-day rate hold now and switch lenders at maturity with zero prepayment penalty.`,
            impact: `~${formatMoney(monthlySavings, currency)}/mo saved`,
            action: 'Compare Renewal Scenarios',
            targetPage: 'mortgage',
            icon: TrendingDown,
            breakdown: [
              { label: 'Months to Renewal', value: `${monthsToRenewal} mo` },
              { label: 'Balance at Renewal', value: formatMoney(snap.balanceAtRenewal || balance, currency) },
              { label: 'Est. Monthly Savings', value: formatMoney(monthlySavings, currency), highlight: true },
              { label: 'Prepayment Penalty', value: formatMoney(0, currency), highlight: true },
            ],
          });
        }
      }
    });

    // 2. Rental Cash-Flow Alert (if user tracks rental properties)
    if (homeCarrying.rental.count > 0 && homeCarrying.rental.netCashFlowMonthly < 0) {
      list.push({
        id: 'rental-negative-carry',
        type: 'warning',
        category: 'mortgage',
        title: 'Rental Property Monthly Top-Up',
        description: `Your ${homeCarrying.rental.count} rental property(ies) require ${formatMoney(
          Math.abs(homeCarrying.rental.netCashFlowMonthly),
          currency
        )}/mo out-of-pocket (${formatMoney(homeCarrying.rental.grossCostMonthly, currency)} carrying cost vs. ${formatMoney(
          homeCarrying.rental.rentalIncomeMonthly,
          currency
        )} rent), though you build +${formatMoney(homeCarrying.rental.principalBuiltMonthly, currency)}/mo in equity.`,
        impact: `${formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo net cash`,
        action: 'Review Carrying Cost Basis',
        targetPage: 'mortgage',
        icon: TrendingUp,
      });
    }

    // 3. High-APR Revolving Credit Cards
    const highInterestCards = creditCards.filter(
      (cc) => (parseFloat(cc.apr) || 0) > 15 && (parseFloat(cc.balance) || 0) > 0
    );
    if (highInterestCards.length > 0) {
      const totalHighDebt = highInterestCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
      const monthlyInt = highInterestCards.reduce(
        (sum, cc) => sum + ((parseFloat(cc.balance) || 0) * (parseFloat(cc.apr) || 0)) / 100 / 12,
        0
      );
      list.push({
        id: 'high-interest-debt',
        type: 'critical',
        category: 'debt',
        title: 'Eliminate High-APR Card Balances',
        description: `You carry ${formatMoney(totalHighDebt, currency)} across ${
          highInterestCards.length
        } card(s) above 15% APR, costing ~${formatMoney(monthlyInt, currency)}/mo in pure interest.`,
        impact: `Save ~${formatMoney(monthlyInt * 12, currency)}/yr`,
        action: 'Simulate Balance Transfer',
        targetPage: 'credit-card',
        icon: AlertCircle,
      });
    }

    // 4. Emergency Fund Runway (Standardized on actual totalMonthlyExpenses)
    const target3Mo = cashFlow.totalMonthlyExpenses * 3;
    if (cashFlow.totalMonthlyExpenses > 0 && liquidSavings < target3Mo) {
      const currentMonths = liquidSavings / cashFlow.totalMonthlyExpenses;
      list.push({
        id: 'emergency-fund',
        type: 'warning',
        category: 'savings',
        title: 'Build 3–6 Month Emergency Buffer',
        description: `Liquid savings (${formatMoney(liquidSavings, currency)}) cover ${currentMonths.toFixed(
          1
        )} months of total household outflows (${formatMoney(
          cashFlow.totalMonthlyExpenses,
          currency
        )}/mo). Recommended 3-month floor is ${formatMoney(target3Mo, currency)}.`,
        impact: `Gap: ${formatMoney(target3Mo - liquidSavings, currency)}`,
        action: 'Update Savings & Goals',
        targetPage: 'investments',
        icon: ShieldCheck,
      });
    }

    // 5. Registered Tax-Sheltered Room
    const tfsaTotal = investments
      .filter((i) => i.type === 'tfsa')
      .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const tfsaRoom = parseFloat(preferences.registeredLimits?.tfsaRoom || '95000') || 95000;
    if (tfsaTotal < tfsaRoom) {
      list.push({
        id: 'tfsa-contribution',
        type: 'info',
        category: 'tax',
        title: 'Unused Tax-Free TFSA Room Available',
        description: `You have ~${formatMoney(
          tfsaRoom - tfsaTotal,
          currency
        )} in remaining TFSA contribution room (${formatMoney(tfsaTotal, currency)} used of ${formatMoney(
          tfsaRoom,
          currency
        )}).`,
        impact: '100% tax-free compounding',
        action: 'Open Investments & Room',
        targetPage: 'investments',
        icon: Wallet,
      });
    }

    // 6. Multi-Loan Payoff Strategy
    const activeNonMort =
      debts.filter((d) => (parseFloat(d.balance) || 0) > 0).length +
      creditCards.filter((c) => (parseFloat(c.balance) || 0) > 0).length;
    if (activeNonMort > 1) {
      list.push({
        id: 'debt-strategy-avalanche',
        type: 'success',
        category: 'debt',
        title: 'Rollover Debt Avalanche Plan',
        description: `With ${activeNonMort} active non-mortgage balances, directing extra cash to the highest-APR balance first minimizes total interest paid.`,
        impact: 'Fastest mathematical payoff',
        action: 'Open Loans & Credit Hub',
        targetPage: 'debt',
        icon: Zap,
      });
    }

    // 7. Budget Overruns (Current Month)
    const currMonthKey = getYearMonthKey();
    budgets.forEach((budget) => {
      const txSpent = transactions
        .filter((tx) => tx.category === budget.category && (tx.date || '').slice(0, 7) === currMonthKey)
        .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0);
      const billsSpent = recurringBills
        .filter((b) => b.category === budget.category)
        .reduce((sum, b) => sum + getRecurringBillMonthlyAmount(b), 0);
      const spent = txSpent + billsSpent + (budget.category === 'Housing' ? cashFlow.housingMonthly : 0);
      const limit = parseFloat(budget.limit) || 0;

      if (limit > 0 && spent > limit) {
        list.push({
          id: `budget-${budget.category}`,
          type: 'critical',
          category: 'savings',
          title: `Over Budget: ${budget.category}`,
          description: `Current month spend is ${formatMoney(spent, currency)}, exceeding your ${formatMoney(
            limit,
            currency
          )} limit.`,
          impact: `Over by ${formatMoney(spent - limit, currency)}`,
          action: 'Adjust Budget Limits',
          targetPage: 'budget',
          icon: AlertCircle,
        });
      }
    });

    return list;
  }, [
    cashFlow,
    currency,
    preferences.useNetIncome,
    preferences.registeredLimits,
    canadaRates.policyRate,
    mortgages,
    rateOptions,
    homeCarrying,
    creditCards,
    liquidSavings,
    investments,
    debts,
    budgets,
    transactions,
    recurringBills,
  ]);

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const savingsRate = cashFlow.savingsRate;
  const dtiRatio =
    monthlyIncome > 0
      ? ((cashFlow.housingMonthly + cashFlow.debtPaymentsMonthly) / monthlyIncome) * 100
      : 0;
  const emergencyRunway = totalMonthlyOutflow > 0 ? liquidSavings / totalMonthlyOutflow : 0;
  const totalLiveMortgageDebt = mortgages.reduce(
    (s, m) => s + getMortgageSnapshotAsOf(m, new Date(), rateOptions).liveBalance,
    0
  );
  const totalAssets =
    investments.reduce((s, i) => s + (parseFloat(i.value) || 0), 0) +
    mortgages.reduce((s, m) => s + (parseFloat(m.propertyValue) || 0), 0);
  const totalLiabilities =
    creditCards.reduce((s, c) => s + (parseFloat(c.balance) || 0), 0) +
    debts.reduce((s, d) => s + (parseFloat(d.balance) || 0), 0) +
    totalLiveMortgageDebt;
  const netWorthToIncome =
    cashFlow.grossMonthlyIncome > 0
      ? (totalAssets - totalLiabilities) / (cashFlow.grossMonthlyIncome * 12)
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Optimization & What-If Lab"
        subtitle="Stress-test household cash flow and act on personalized financial recommendations"
        icon={Lightbulb}
        accent="amber"
      />

      {/* Analyst Financial Ratios Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="saas-card p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase">Savings Rate</p>
          <p
            className={`text-2xl font-heading font-bold tabular-nums mt-1 ${
              savingsRate >= 20
                ? 'text-emerald-600 dark:text-emerald-400'
                : savingsRate >= 10
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {savingsRate.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Target: ≥ 20%</p>
        </div>
        <div className="saas-card p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase">Debt-to-Income (DTI)</p>
          <p
            className={`text-2xl font-heading font-bold tabular-nums mt-1 ${
              dtiRatio <= 36
                ? 'text-emerald-600 dark:text-emerald-400'
                : dtiRatio <= 44
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {dtiRatio.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Lender max: ~44%</p>
        </div>
        <div className="saas-card p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase">Emergency Runway</p>
          <p
            className={`text-2xl font-heading font-bold tabular-nums mt-1 ${
              emergencyRunway >= 3
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {emergencyRunway.toFixed(1)} mo
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Target: 3–6 months</p>
        </div>
        <div className="saas-card p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase">Net Worth / Income</p>
          <p className="text-2xl font-heading font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
            {netWorthToIncome.toFixed(1)}x
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Annual gross multiple</p>
        </div>
      </div>

      {/* Interactive Household What-If Simulator */}
      <Card
        title="Interactive Household What-If Simulator"
        subtitle="Model side income, spending cuts, or Bank of Canada rate shifts without altering saved accounts"
        headerAction={
          (incomeDelta !== 0 || expenseCut !== 0 || rateDeltaBps !== 0) && (
            <button
              type="button"
              onClick={() => {
                setIncomeDelta(0);
                setExpenseCut(0);
                setRateDeltaBps(0);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                  Monthly Take-Home Change (Raise / Side Income / Rent)
                </span>
                <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                  {incomeDelta >= 0 ? '+' : ''}
                  {formatMoney(incomeDelta, currency)}/mo
                </span>
              </div>
              <input
                type="range"
                min={-2000}
                max={4000}
                step={100}
                value={incomeDelta}
                onChange={(e) => setIncomeDelta(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="text-slate-700 dark:text-slate-200">Monthly Expense Reduction</span>
                <span className="tabular-nums text-blue-600 dark:text-blue-400">
                  -{formatMoney(expenseCut, currency)}/mo
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3000}
                step={50}
                value={expenseCut}
                onChange={(e) => setExpenseCut(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="text-slate-700 dark:text-slate-200">
                  BoC Variable Mortgage Rate Shift (bps)
                </span>
                <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                  {rateDeltaBps >= 0 ? '+' : ''}
                  {rateDeltaBps} bps
                </span>
              </div>
              <input
                type="range"
                min={-150}
                max={200}
                step={25}
                value={rateDeltaBps}
                onChange={(e) => setRateDeltaBps(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3 tabular-nums">
            <div className="col-span-2 p-4 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Simulated Monthly Cash Flow
              </p>
              <p
                className={`text-2xl font-heading font-bold mt-1 ${
                  simulatedNet >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {simulatedNet >= 0 ? '+' : ''}
                {formatMoney(simulatedNet, currency)}/mo
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {netDeltaVsCurrent >= 0 ? '+' : ''}
                {formatMoney(netDeltaVsCurrent, currency)}/mo vs. current ({formatMoney(netDeltaVsCurrent * 12, currency)}/yr)
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">New Savings Rate</p>
              <p className="text-lg font-heading font-bold text-slate-900 dark:text-white mt-0.5">
                {simulatedSavingsRate.toFixed(1)}%
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30">
              <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">Annual Impact</p>
              <p className="text-lg font-heading font-bold text-slate-900 dark:text-white mt-0.5">
                {simulatedNet >= 0 ? '+' : ''}
                {formatMoney(simulatedNet * 12, currency)}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Recommendations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {suggestions.length > 0 ? (
          suggestions.map((suggestion) => (
            <Card
              key={suggestion.id}
              className={`border-l-4 ${
                suggestion.type === 'critical'
                  ? 'border-l-red-500'
                  : suggestion.type === 'warning'
                  ? 'border-l-amber-500'
                  : suggestion.type === 'success'
                  ? 'border-l-emerald-500'
                  : 'border-l-blue-500'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`p-2.5 rounded-xl shrink-0 ${
                    suggestion.type === 'critical'
                      ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                      : suggestion.type === 'warning'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                      : suggestion.type === 'success'
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  }`}
                >
                  <suggestion.icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      suggestion.type === 'critical'
                        ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        : suggestion.type === 'warning'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : suggestion.type === 'success'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    }`}
                  >
                    {suggestion.category}
                  </span>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white mt-2">
                    {suggestion.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                    {suggestion.description}
                  </p>

                  {suggestion.breakdown && suggestion.breakdown.length > 0 && (
                    <div className="mt-3.5 rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-800">
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                        {suggestion.breakdown.map((row, i) => (
                          <div
                            key={i}
                            className={`flex items-center justify-between px-3 py-1.5 text-xs ${
                              row.highlight
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                                : 'bg-white dark:bg-slate-900'
                            }`}
                          >
                            <span className="text-slate-500 dark:text-slate-400">{row.label}</span>
                            <span
                              className={`font-bold ${
                                row.highlight
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {row.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestion.steps && suggestion.steps.length > 0 && (
                    <ol className="mt-3 space-y-1.5">
                      {suggestion.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold flex items-center justify-center">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-slate-400">Impact</span>
                      <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {suggestion.impact}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate?.(suggestion.targetPage)}
                      className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-slate-900 dark:bg-indigo-600 text-white rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity"
                    >
                      {suggestion.action}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          ))
        ) : (
          <div className="col-span-full py-16 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <ShieldCheck className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Your Finances Look Great!</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              No urgent action items detected across your balance sheet or monthly cash flow.
            </p>
          </div>
        )}
      </div>

      {/* Live Rate & Macro Context Card */}
      <Card
        title="Live Canadian Rate & Portfolio Context"
        subtitle={`Bank of Canada Policy Rate ${canadaRates.policyRate.toFixed(2)}% · Prime Rate ${canadaRates.primeRate.toFixed(2)}%`}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm">
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1">Bank of Canada Benchmark</p>
            <p className="text-slate-600 dark:text-slate-300">
              Current Policy Rate is <strong>{canadaRates.policyRate.toFixed(2)}%</strong> and Prime is{' '}
              <strong>{canadaRates.primeRate.toFixed(2)}%</strong>. Use the slider above to stress-test variable rate changes.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1">Home Carrying Cost Basis</p>
            <p className="text-slate-600 dark:text-slate-300">
              Net carrying cost across {homeCarrying.propertyCount} propert{homeCarrying.propertyCount === 1 ? 'y' : 'ies'} is{' '}
              <strong>{formatMoney(homeCarrying.netCarryingCostMonthly, currency)}/mo</strong> after{' '}
              {formatMoney(homeCarrying.rentalIncomeMonthly, currency)}/mo in rental income.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-white mb-1">Emergency &amp; Liquidity Target</p>
            <p className="text-slate-600 dark:text-slate-300">
              Based on {formatMoney(totalMonthlyOutflow, currency)}/mo in outflows, a 6-month reserve equals{' '}
              <strong>{formatMoney(totalMonthlyOutflow * 6, currency)}</strong>.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default AIInsights;
