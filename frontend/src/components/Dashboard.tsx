import React, { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  CreditCard,
  Target,
  AlertTriangle,
  ArrowUpRight,
  ShieldCheck,
  Plus,
  X,
  LayoutGrid,
  Pencil,
  FileText,
  Wallet,
  Building2,
  Scale,
  CalendarClock,
  Sparkles,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance } from '../context/FinanceContext';
import {
  calculateFamilyCashFlow,
  getMortgageSnapshotAsOf,
  getUpcomingRecurringBills,
  getUpcomingMortgageRenewals,
  buildTwelveMonthProjection,
  getHouseholdHomeCarryingCost,
  formatMoney,
} from '../lib/financeMath';
import type { Page } from '../types';

interface DashboardProps {
  onNavigate?: (page: Page) => void;
}

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const {
    investments,
    income,
    creditCards,
    debts,
    mortgages,
    recurringBills,
    transactions,
    goals,
    addGoal,
    updateGoal,
    removeGoal,
    preferences,
    canadaRates,
    rateShockBps,
  } = useFinance();

  const currency = preferences.currency;
  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState<{
    name: string;
    target: string;
    current: string;
    color: string;
    linkedType: 'savings' | 'investments' | 'custom';
  }>({ name: '', target: '', current: '', color: '#4F46E5', linkedType: 'custom' });

  // Live amortized mortgage balances as of today (with live BoC variable rate options)
  const mortgageSnaps = useMemo(
    () => mortgages.map((m) => ({ m, snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions) })),
    [mortgages, rateOptions]
  );
  const totalLiveMortgageBalance = mortgageSnaps.reduce((sum, x) => sum + x.snap.liveBalance, 0);

  // Core balance sheet
  const totalPropertyValue = mortgages.reduce((sum, m) => sum + (parseFloat(m.propertyValue) || 0), 0);
  const totalInvestmentsValue = investments.reduce((sum, inv) => sum + (parseFloat(inv.value) || 0), 0);
  const liquidSavings = investments
    .filter((i) => i.type === 'savings')
    .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
  const investedAssets = Math.max(0, totalInvestmentsValue - liquidSavings);

  const totalCreditBalance = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
  const totalLoansBalance = debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0);

  const totalAssets = totalInvestmentsValue + totalPropertyValue;
  const totalDebts = totalCreditBalance + totalLoansBalance + totalLiveMortgageBalance;
  const netWorth = totalAssets - totalDebts;

  // Family cash flow (with live BoC rateOptions)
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

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const monthlySurplus = cashFlow.monthlyNetCashFlow;
  const savingsRate = cashFlow.savingsRate;
  const debtRatio = totalAssets > 0 ? (totalDebts / totalAssets) * 100 : 0;

  // Deterministic 12-month forward Net Worth trajectory (replaces fake historical multipliers)
  const forwardProjection = useMemo(
    () =>
      buildTwelveMonthProjection(
        netWorth,
        cashFlow.monthlyNetCashFlow,
        mortgages,
        rateOptions
      ),
    [netWorth, cashFlow.monthlyNetCashFlow, mortgages, rateOptions]
  );

  const projected12MoDelta =
    forwardProjection.length > 1
      ? forwardProjection[forwardProjection.length - 1].netWorth - forwardProjection[0].netWorth
      : 0;

  // Outcrowd Color-Coded Progress Blocks (Monthly Cash-Flow Allocation against Take-Home Income)
  const incomeBase = Math.max(1, monthlyIncome, totalMonthlyOutflow);
  const progressBlocks: {
    label: string;
    amount: number;
    pctOfIncome: number;
    accentBg: string;
    barColor: string;
    pillText: string;
    page: Page;
  }[] = [
    {
      label: 'Housing (PITI + HOA)',
      amount: cashFlow.housingMonthly,
      pctOfIncome: (cashFlow.housingMonthly / incomeBase) * 100,
      accentBg: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-100 dark:border-indigo-900/50',
      barColor: 'bg-indigo-600',
      pillText: 'text-indigo-700 dark:text-indigo-300 bg-indigo-100/80 dark:bg-indigo-950/80',
      page: 'mortgage',
    },
    {
      label: 'Recurring Family Bills',
      amount: cashFlow.recurringBillsMonthly,
      pctOfIncome: (cashFlow.recurringBillsMonthly / incomeBase) * 100,
      accentBg: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/50',
      barColor: 'bg-emerald-600',
      pillText: 'text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/80',
      page: 'budget',
    },
    {
      label: 'Variable Spending',
      amount: cashFlow.variableSpendingMonthly,
      pctOfIncome: (cashFlow.variableSpendingMonthly / incomeBase) * 100,
      accentBg: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/50',
      barColor: 'bg-amber-500',
      pillText: 'text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/80',
      page: 'budget',
    },
    {
      label: 'Loan & Card Minimums',
      amount: cashFlow.debtPaymentsMonthly,
      pctOfIncome: (cashFlow.debtPaymentsMonthly / incomeBase) * 100,
      accentBg: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/50',
      barColor: 'bg-rose-500',
      pillText: 'text-rose-700 dark:text-rose-300 bg-rose-100/80 dark:bg-rose-950/80',
      page: 'debt',
    },
  ];

  // Financial Health Score (0 - 100) standardized on cashFlow.totalMonthlyExpenses
  const totalCreditLimit = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.credit_limit) || 0), 0);
  const creditUtilization = totalCreditLimit > 0 ? (totalCreditBalance / totalCreditLimit) * 100 : 0;
  const emergencyMonths = totalMonthlyOutflow > 0 ? liquidSavings / totalMonthlyOutflow : 0;

  const utilScore = creditUtilization <= 10 ? 25 : creditUtilization <= 30 ? 20 : creditUtilization <= 50 ? 12 : 5;
  const debtScore = debtRatio <= 30 ? 25 : debtRatio <= 60 ? 20 : debtRatio <= 85 ? 12 : 5;
  const emergencyScore = emergencyMonths >= 6 ? 25 : emergencyMonths >= 3 ? 20 : emergencyMonths >= 1 ? 12 : 5;
  const cashflowScore = !cashFlow.isDeficit && savingsRate >= 20 ? 25 : !cashFlow.isDeficit ? 18 : 6;
  const healthScore = utilScore + debtScore + emergencyScore + cashflowScore;

  const assetBreakdown = [
    { name: 'Real Estate', value: totalPropertyValue, color: '#4F46E5' },
    { name: 'Investments', value: investedAssets, color: '#10B981' },
    { name: 'Liquid Cash', value: liquidSavings, color: '#0EA5E9' },
  ].filter((a) => a.value > 0);

  // 30-Day Upcoming Bills & Mortgage Renewals Timeline
  const upcomingBills = useMemo(
    () => getUpcomingRecurringBills(recurringBills).slice(0, 5),
    [recurringBills]
  );
  const upcomingRenewals = useMemo(
    () => getUpcomingMortgageRenewals(mortgages, rateOptions),
    [mortgages, rateOptions]
  );

  // Home carrying cost basis (Mortgages + Tax/Insurance/HOA vs Rental Income)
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Household Workspace"
        subtitle={`${preferences.householdName} · Live balance sheet, monthly cash flow & upcoming schedule`}
        icon={LayoutGrid}
        accent="indigo"
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate?.('insights')}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>What-If Lab</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('summary')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-95 transition-opacity shadow-sm"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Family Report</span>
            </button>
          </>
        }
      />

      {/* Deficit Status Banner */}
      {cashFlow.isDeficit && (
        <div
          role="alert"
          className="p-4 sm:p-5 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-[20px] shadow-[0_2px_12px_-4px_rgba(220,38,38,0.08)] flex flex-col sm:flex-row sm:items-center gap-4"
        >
          <div
            className="w-10 h-10 bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 ring-1 ring-red-200/70 dark:ring-red-900 rounded-2xl flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              Monthly Household Deficit: -{formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo ({formatMoney(cashFlow.annualNetCashFlow, currency)}/yr)
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
              Outflows ({formatMoney(totalMonthlyOutflow, currency)}) exceed{' '}
              {preferences.useNetIncome ? 'after-tax take-home pay' : 'gross income'} ({formatMoney(monthlyIncome, currency)}).
              {cashFlow.deficitRunwayMonths !== null
                ? ` Liquid savings cover ~${cashFlow.deficitRunwayMonths.toFixed(1)} months.`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('insights')}
            className="px-4 py-2 bg-red-600 text-white text-xs sm:text-sm rounded-xl font-semibold hover:bg-red-700 transition-colors shrink-0"
          >
            Simulate Fixes
          </button>
        </div>
      )}

      {/* Outcrowd 4-Column Light SaaS KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <Scale className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
              {(100 - debtRatio).toFixed(0)}% equity
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5">Total Net Worth</p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(netWorth, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {formatMoney(totalAssets, currency)} assets · {formatMoney(totalDebts, currency)} debt
          </p>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                cashFlow.isDeficit
                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
              aria-hidden="true"
            >
              {cashFlow.isDeficit ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                cashFlow.isDeficit
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              {savingsRate.toFixed(1)}% rate
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5">
            {cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus'}
          </p>
          <p
            className={`text-2xl font-heading font-bold tabular-nums mt-0.5 ${
              cashFlow.isDeficit
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {monthlySurplus > 0 ? '+' : ''}
            {formatMoney(monthlySurplus, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {monthlySurplus >= 0 ? '+' : ''}
            {formatMoney(cashFlow.annualNetCashFlow, currency)}/yr net impact
          </p>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              {preferences.useNetIncome ? 'After-Tax' : 'Pre-Tax'}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5">
            Monthly Household Income
          </p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(monthlyIncome, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {income.length} stream{income.length === 1 ? '' : 's'} · Tax -{formatMoney(cashFlow.estimatedMonthlyTax, currency)}/mo
          </p>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center"
              aria-hidden="true"
            >
              <CreditCard className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 tabular-nums">
              {emergencyMonths.toFixed(1)} mo runway
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-3.5">
            Total Monthly Outflows
          </p>
          <p className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatMoney(totalMonthlyOutflow, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            Essential {formatMoney(cashFlow.essentialMonthly, currency)} · Wants {formatMoney(cashFlow.discretionaryMonthly, currency)}
          </p>
        </div>
      </div>

      {/* Total Outstanding Mortgages & Other Loans */}
      <Card
        title="Total Outstanding Loans & Liabilities"
        subtitle="Combined live mortgage balances, installment loans, and credit card debt"
        headerAction={
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 tabular-nums">
            Total Debt: {formatMoney(totalDebts, currency)}
          </span>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate?.('mortgage')}
            className="p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/60 dark:bg-indigo-950/25 text-left hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                Mortgage Loans
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100/80 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 tabular-nums">
                {mortgages.length} {mortgages.length === 1 ? 'loan' : 'loans'}
              </span>
            </div>
            <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatMoney(totalLiveMortgageBalance, currency)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              {homeCarrying.rental.count > 0
                ? `Primary ${formatMoney(homeCarrying.primary.totalBalance, currency)} · Rental ${formatMoney(homeCarrying.rental.totalBalance, currency)}`
                : mortgageSnaps.length > 0
                ? mortgageSnaps.map((x) => `${x.m.name}: ${formatMoney(x.snap.liveBalance, currency)}`).join(' · ')
                : 'No active mortgages'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.('debt')}
            className="p-4 rounded-2xl border border-amber-100 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/25 text-left hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                Other Loans
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 tabular-nums">
                {debts.length} {debts.length === 1 ? 'loan' : 'loans'}
              </span>
            </div>
            <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatMoney(totalLoansBalance, currency)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              {debts.length > 0
                ? debts.map((d) => `${d.name}: ${formatMoney(parseFloat(d.balance) || 0, currency)}`).join(' · ')
                : 'No auto, student, or personal loans'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.('debt')}
            className="p-4 rounded-2xl border border-rose-100 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/25 text-left hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                Credit Cards
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100/80 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 tabular-nums">
                {creditCards.length} {creditCards.length === 1 ? 'card' : 'cards'}
              </span>
            </div>
            <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatMoney(totalCreditBalance, currency)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              {creditCards.length > 0
                ? `${creditUtilization.toFixed(1)}% utilization across ${formatMoney(totalCreditLimit, currency)} limit`
                : 'No credit card balances'}
            </p>
          </button>

          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-[#F4F6F9]/80 dark:bg-slate-800/50 text-left">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                All Outstanding Loans
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 tabular-nums">
                {debtRatio.toFixed(0)}% of assets
              </span>
            </div>
            <p className="text-xl font-heading font-bold tabular-nums text-red-600 dark:text-red-400 mt-2">
              {formatMoney(totalDebts, currency)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              Mortgages {totalDebts > 0 ? ((totalLiveMortgageBalance / totalDebts) * 100).toFixed(0) : 0}% · Other{' '}
              {totalDebts > 0 ? (((totalLoansBalance + totalCreditBalance) / totalDebts) * 100).toFixed(0) : 0}%
            </p>
          </div>
        </div>
      </Card>

      {/* Home Carrying Cost Basis vs Rental Income */}
      <Card
        title="Monthly Cost Basis for Carrying Homes"
        subtitle="Total mortgages & home expenses (tax, insurance, HOA) offset by incoming rental income"
        headerAction={
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full tabular-nums ${
                homeCarrying.netCarryingCostMonthly <= 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
              }`}
            >
              {homeCarrying.netCarryingCostMonthly <= 0 ? 'Net Surplus: +' : 'Net Cost Basis: '}
              {formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}/mo
            </span>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate?.('mortgage')}
            className="p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/25 text-left hover:shadow-sm transition-all"
          >
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Total Mortgage P&amp;I
            </span>
            <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatMoney(homeCarrying.mortgagePI, currency)}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Interest {formatMoney(homeCarrying.interestCostMonthly, currency)} · Principal +{formatMoney(homeCarrying.principalBuiltMonthly, currency)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.('mortgage')}
            className="p-4 rounded-2xl border border-amber-100 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/25 text-left hover:shadow-sm transition-all"
          >
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Other Home Expenses
            </span>
            <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatMoney(homeCarrying.otherHomeExpensesMonthly, currency)}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              Tax {formatMoney(homeCarrying.propertyTaxMonthly, currency)} · Ins {formatMoney(homeCarrying.insuranceMonthly, currency)} · HOA {formatMoney(homeCarrying.hoaMonthly, currency)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.('income')}
            className="p-4 rounded-2xl border border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/25 text-left hover:shadow-sm transition-all"
          >
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Rents Coming In
            </span>
            <p className="text-xl font-heading font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-2">
              +{formatMoney(homeCarrying.rentalIncomeMonthly, currency)}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              {homeCarrying.rentalStreams.length > 0
                ? homeCarrying.rentalStreams.map((r) => `${r.name}: ${formatMoney(r.monthlyAmount, currency)}`).join(' · ')
                : 'No rental income streams'}
            </p>
          </button>

          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-[#F4F6F9]/80 dark:bg-slate-800/50 text-left">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              {homeCarrying.netCarryingCostMonthly <= 0 ? 'Net Rental Cash Profit' : 'Net Monthly Cost Basis'}
            </span>
            <p
              className={`text-xl font-heading font-bold tabular-nums mt-2 ${
                homeCarrying.netCarryingCostMonthly <= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {homeCarrying.netCarryingCostMonthly <= 0 ? '+' : ''}
              {formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Gross {formatMoney(homeCarrying.grossCarryingCostMonthly, currency)} · True cost after equity:{' '}
              {formatMoney(homeCarrying.economicCostMonthly, currency)}/mo
            </p>
          </div>
        </div>

        {/* Primary vs Rental Split */}
        <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F4F6F9]/80 dark:bg-slate-800/40 flex items-center justify-between gap-2 tabular-nums">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Primary Home ({homeCarrying.primary.count})
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {formatMoney(homeCarrying.primary.grossCostMonthly, currency)}/mo
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F4F6F9]/80 dark:bg-slate-800/40 flex items-center justify-between gap-2 tabular-nums">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Rental ({homeCarrying.rental.count}) · Net Cash Flow
            </span>
            <span
              className={`font-bold ${
                homeCarrying.rental.netCashFlowMonthly >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {homeCarrying.rental.netCashFlowMonthly >= 0 ? '+' : ''}
              {formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo
            </span>
          </div>
        </div>
      </Card>

      {/* Outcrowd Signature Color-Coded Progress Blocks */}
      <Card
        title="Monthly Outflow Allocation"
        subtitle={`Color-coded share of your ${formatMoney(monthlyIncome, currency)} monthly take-home income`}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigate?.('budget')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
          >
            Manage Budget <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {progressBlocks.map((block) => (
            <button
              key={block.label}
              type="button"
              onClick={() => onNavigate?.(block.page)}
              className={`p-4 rounded-2xl border text-left transition-all hover:shadow-sm ${block.accentBg}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {block.label}
                </span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${block.pillText}`}>
                  {block.pctOfIncome.toFixed(0)}%
                </span>
              </div>
              <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-2">
                {formatMoney(block.amount, currency)}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
              </p>
              <div className="w-full h-2 rounded-full bg-white/80 dark:bg-slate-800 mt-3 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${block.barColor}`}
                  style={{ width: `${Math.min(100, block.pctOfIncome)}%` }}
                />
              </div>
            </button>
          ))}
        </div>
      </Card>

      {/* Main Analytics Grid: 12-Month Net Worth Trajectory + Status Ring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="12-Month Net Worth Trajectory"
          subtitle="Deterministic projection from monthly cash flow + scheduled mortgage principal paydown"
          className="lg:col-span-8"
          headerAction={
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full tabular-nums ${
                projected12MoDelta >= 0
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
              }`}
            >
              12M Est: {projected12MoDelta >= 0 ? '+' : ''}
              {formatMoney(projected12MoDelta, currency)}
            </span>
          }
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={forwardProjection} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwProjFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => `${Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      currency={currency}
                      formatter={(v) => formatMoney(v, currency)}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="netWorth"
                  stroke="#4F46E5"
                  strokeWidth={2.5}
                  fill="url(#nwProjFill)"
                  name="Projected Net Worth"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Outcrowd Status Ring: Financial Health + Asset Mix */}
        <Card
          title="Health & Asset Mix"
          subtitle="Composite household status ring"
          className="lg:col-span-4"
        >
          <div className="space-y-5">
            <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/60">
              <div className="relative w-20 h-20 shrink-0">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    className="stroke-slate-200 dark:stroke-slate-700"
                    strokeWidth="10"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke={healthScore >= 80 ? '#10B981' : healthScore >= 60 ? '#4F46E5' : '#F59E0B'}
                    strokeWidth="10"
                    fill="none"
                    strokeDasharray={`${(healthScore / 100) * 251.3} 251.3`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white">
                    {healthScore}
                  </span>
                  <span className="text-[9px] font-semibold text-slate-400 uppercase">Score</span>
                </div>
              </div>
              <div className="flex-1 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                  <span>
                    {healthScore >= 80 ? 'Strong Standing' : healthScore >= 60 ? 'Healthy Progress' : 'Action Recommended'}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500 dark:text-slate-400">
                  <span>Card Utilization</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {creditUtilization.toFixed(0)}%
                  </span>
                </div>
                <div className="flex justify-between text-slate-500 dark:text-slate-400">
                  <span>Debt-to-Asset</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {debtRatio.toFixed(0)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-28 h-28 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={assetBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={32}
                      outerRadius={50}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {assetBreakdown.map((entry, idx) => (
                        <Cell key={`asset-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip currency={currency} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 space-y-2 text-xs">
                {assetBreakdown.map((item) => {
                  const pct = totalAssets > 0 ? (item.value / totalAssets) * 100 : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                        {pct.toFixed(0)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Bottom Row: Upcoming Bills & Renewals Timeline + Household Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="Upcoming Bills & Renewals"
          subtitle="Next 30-day recurring due dates & mortgage maturity countdown"
          className="lg:col-span-6"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate?.('budget')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              All Bills
            </button>
          }
        >
          <div className="space-y-2.5">
            {upcomingRenewals
              .filter((r) => r.daysToRenewal <= 365)
              .map((ren) => (
                <button
                  key={`ren-${ren.mortgage.id}`}
                  type="button"
                  onClick={() => onNavigate?.('mortgage')}
                  className="w-full p-3 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900/60 flex items-center justify-between gap-3 text-left hover:bg-indigo-100/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {ren.mortgage.name} Renewal
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ren.renewalLabel} · Est. bal {formatMoney(ren.balanceAtRenewal, currency)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shrink-0 tabular-nums">
                    {ren.daysToRenewal <= 0 ? 'Due' : `In ${ren.monthsToRenewal} mo`}
                  </span>
                </button>
              ))}

            {upcomingBills.map((item) => (
              <div
                key={item.bill.id}
                className="p-3 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.bill.name}
                      </p>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                        {item.bill.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Due {item.nextDueLabel} (Day {item.dueDay})
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {formatMoney(parseFloat(item.bill.amount) || 0, currency)}
                  </p>
                  <p
                    className={`text-[10px] font-semibold ${
                      item.daysUntilDue <= 5
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.daysUntilDue === 0
                      ? 'Due today'
                      : item.daysUntilDue === 1
                      ? 'Tomorrow'
                      : `In ${item.daysUntilDue} days`}
                  </p>
                </div>
              </div>
            ))}

            {upcomingBills.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                No recurring bills scheduled yet. Add bills with due days in Budget &amp; Bills.
              </p>
            )}
          </div>
        </Card>

        <Card
          title="Household Financial Goals"
          subtitle="Milestones linked to live savings, investments, or custom targets"
          className="lg:col-span-6"
          headerAction={
            <button
              type="button"
              onClick={() => {
                setEditingGoalId(null);
                setNewGoal({
                  name: '',
                  target: '',
                  current: '',
                  color: '#4F46E5',
                  linkedType: 'custom',
                });
                setShowAddGoal(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-95 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Goal
            </button>
          }
        >
          <div className="space-y-4">
            {goals.map((goal) => {
              const currentAmount =
                goal.linkedType === 'savings'
                  ? liquidSavings
                  : goal.linkedType === 'investments'
                  ? investedAssets
                  : parseFloat(goal.current) || 0;
              const targetAmount = Math.max(1, parseFloat(goal.target) || 1);
              const progress = Math.min(100, (currentAmount / targetAmount) * 100);
              return (
                <div
                  key={goal.id}
                  className="p-3.5 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Target className="w-4 h-4 shrink-0" style={{ color: goal.color }} aria-hidden="true" />
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {goal.name}
                      </span>
                      {goal.linkedType && goal.linkedType !== 'custom' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Auto-{goal.linkedType}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoalId(goal.id);
                          setNewGoal({
                            name: goal.name,
                            target: goal.target,
                            current: currentAmount.toString(),
                            color: goal.color,
                            linkedType: goal.linkedType || 'custom',
                          });
                          setShowAddGoal(true);
                        }}
                        className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition-colors"
                        aria-label={`Edit ${goal.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeGoal(goal.id)}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                        aria-label={`Remove ${goal.name}`}
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white shrink-0">
                      {progress.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-full bg-white dark:bg-slate-900 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${progress}%`, backgroundColor: goal.color }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>Current: {formatMoney(currentAmount, currency)}</span>
                    <span>Target: {formatMoney(targetAmount, currency)}</span>
                  </div>
                </div>
              );
            })}
            {goals.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                No financial goals yet. Click &ldquo;Add Goal&rdquo; to set a household target.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Add / Edit Goal Modal (preserves linkedType explicitly) */}
      <Modal
        isOpen={showAddGoal}
        onClose={() => {
          setShowAddGoal(false);
          setEditingGoalId(null);
        }}
        title={editingGoalId ? 'Edit Household Goal' : 'Add Household Goal'}
        subtitle="Link automatically to live savings/investments or track a custom amount"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddGoal(false);
                setEditingGoalId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!newGoal.name || !newGoal.target) return;
                const payload = {
                  name: newGoal.name,
                  target: String(Math.max(1, parseFloat(newGoal.target) || 1)),
                  current: String(Math.max(0, parseFloat(newGoal.current) || 0)),
                  color: newGoal.color,
                  linkedType: newGoal.linkedType,
                };
                if (editingGoalId) {
                  await updateGoal(editingGoalId, payload);
                } else {
                  await addGoal(payload);
                }
                setEditingGoalId(null);
                setShowAddGoal(false);
              }}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700 transition-colors"
            >
              {editingGoalId ? 'Save Changes' : 'Save Goal'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Goal Name
            </label>
            <input
              type="text"
              placeholder="e.g., Emergency Reserve or Kids RESP"
              value={newGoal.name}
              onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Progress Source
            </label>
            <select
              value={newGoal.linkedType}
              onChange={(e) =>
                setNewGoal({
                  ...newGoal,
                  linkedType: e.target.value as 'savings' | 'investments' | 'custom',
                })
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              <option value="custom">Custom Manual Amount</option>
              <option value="savings">Auto-Linked to Liquid Savings ({formatMoney(liquidSavings, currency)})</option>
              <option value="investments">Auto-Linked to Investments ({formatMoney(investedAssets, currency)})</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Current Saved
              </label>
              <input
                type="number"
                min={0}
                disabled={newGoal.linkedType !== 'custom'}
                value={
                  newGoal.linkedType === 'savings'
                    ? liquidSavings
                    : newGoal.linkedType === 'investments'
                    ? investedAssets
                    : newGoal.current
                }
                onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-60 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Amount
              </label>
              <input
                type="number"
                min={1}
                placeholder="50000"
                value={newGoal.target}
                onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Dashboard;
