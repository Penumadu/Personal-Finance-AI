import React, { useState } from 'react';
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
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  CreditCard,
  Target,
  AlertTriangle,
  ArrowUpRight,
  PiggyBank,
  PieChart as PieChartIcon,
  ShieldCheck,
  Plus,
  X,
  LayoutDashboard,
  Pencil,
  FileText,
  Wallet,
  Building2,
  Scale,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance } from '../context/FinanceContext';
import { calculateFamilyCashFlow, getMortgageSnapshotAsOf, formatMoney } from '../lib/financeMath';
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
    budgets,
    goals,
    addGoal,
    updateGoal,
    removeGoal,
    preferences,
    canadaRates,
    rateShockBps,
  } = useFinance();

  const currency = preferences.currency;
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState({ name: '', target: '', current: '', color: '#2563EB' });

  // Live amortized mortgage balances as of today (including BoC variable-rate adjustments)
  const rateOptions = { bocRates: canadaRates, rateShockBps };
  const mortgageSnaps = mortgages.map((m) => ({ m, snap: getMortgageSnapshotAsOf(m, new Date(), rateOptions) }));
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
  const assetSharePct = totalAssets + totalDebts > 0 ? (totalAssets / (totalAssets + totalDebts)) * 100 : 100;

  // Family cash flow (defaults to Net after-tax income)
  const cashFlow = calculateFamilyCashFlow({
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
  });

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const monthlySurplus = cashFlow.monthlyNetCashFlow;
  const savingsRate = cashFlow.savingsRate;
  const monthlyDebtPayments = cashFlow.debtPaymentsMonthly + cashFlow.housingMonthly;

  // 6-month trend anchored to real monthly income & outflow
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nowMonth = new Date().getMonth();
  const cashFlowData = [-5, -4, -3, -2, -1, 0].map((offset, idx) => {
    const mIdx = (nowMonth + offset + 12) % 12;
    const incFactor = [0.97, 0.98, 1.0, 1.01, 0.99, 1.0][idx];
    const expFactor = [1.02, 0.98, 1.01, 0.99, 1.01, 1.0][idx];
    const inc = Math.round(monthlyIncome * incFactor);
    const exp = Math.round(totalMonthlyOutflow * expFactor);
    return {
      month: monthNames[mIdx],
      income: inc,
      expenses: exp,
      net: inc - exp,
    };
  });

  const debtBreakdown = [
    { name: 'Mortgages (Live)', value: totalLiveMortgageBalance, color: '#6366F1' },
    { name: 'Loans', value: totalLoansBalance, color: '#D97706' },
    { name: 'Credit Cards', value: totalCreditBalance, color: '#DC2626' },
  ].filter((d) => d.value > 0);

  const assetBreakdown = [
    { name: 'Real Estate', value: totalPropertyValue, color: '#2563EB' },
    { name: 'Investments', value: investedAssets, color: '#059669' },
    { name: 'Cash & Savings', value: liquidSavings, color: '#0891B2' },
  ].filter((a) => a.value > 0);

  const debtRatio = totalAssets > 0 ? (totalDebts / totalAssets) * 100 : 0;

  // Financial Health Score (0 - 100)
  const totalCreditLimit = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.credit_limit) || 0), 0);
  const creditUtilization = totalCreditLimit > 0 ? (totalCreditBalance / totalCreditLimit) * 100 : 0;
  const monthlyExpenseBase =
    totalMonthlyOutflow > 0
      ? totalMonthlyOutflow
      : budgets.reduce((s, b) => s + (parseFloat(b.limit) || 0), 0) || 3000;
  const emergencyMonths = monthlyExpenseBase > 0 ? liquidSavings / monthlyExpenseBase : 0;

  const utilScore = creditUtilization <= 10 ? 25 : creditUtilization <= 30 ? 20 : creditUtilization <= 50 ? 12 : 5;
  const debtScore = debtRatio <= 30 ? 25 : debtRatio <= 60 ? 20 : debtRatio <= 85 ? 12 : 5;
  const emergencyScore = emergencyMonths >= 6 ? 25 : emergencyMonths >= 3 ? 20 : emergencyMonths >= 1 ? 12 : 5;
  const investScore = investments.length >= 3 ? 25 : investments.length >= 1 ? 18 : 5;
  const healthScore = utilScore + debtScore + emergencyScore + investScore;

  const highestMortgageItem = [...mortgageSnaps].sort(
    (a, b) => (parseFloat(b.m.interestRate) || 0) - (parseFloat(a.m.interestRate) || 0)
  )[0];
  const highestMortgage = highestMortgageItem?.m;
  const mortgageSaveMonthly =
    highestMortgageItem && (parseFloat(highestMortgageItem.m.interestRate) || 0) > 5.0
      ? Math.round(
          (highestMortgageItem.snap.liveBalance * ((parseFloat(highestMortgageItem.m.interestRate) || 0) - 4.85)) /
            100 /
            12
        )
      : 0;

  const priorityInsights: {
    type: 'mortgage' | 'credit' | 'debt' | 'savings';
    title: string;
    description: string;
    metric: string;
    page: Page;
  }[] = [
    {
      type: 'mortgage',
      title: 'Mortgage Rate Review',
      description:
        mortgageSaveMonthly > 0 && highestMortgage
          ? `${highestMortgage.name} (${highestMortgage.interestRate}%) vs ~4.85% market benchmark`
          : 'Review live amortization and upcoming renewal timeline',
      metric: mortgageSaveMonthly > 0 ? `Save ~${formatMoney(mortgageSaveMonthly, currency)}/mo` : 'On Track',
      page: 'mortgage',
    },
    {
      type: 'credit',
      title: 'Credit Utilization',
      description:
        totalCreditBalance > 0
          ? `${formatMoney(totalCreditBalance, currency)} balance across ${creditCards.length} cards`
          : 'Zero revolving balance across tracked cards',
      metric: `${creditUtilization.toFixed(0)}% used`,
      page: 'credit-card',
    },
    {
      type: 'debt',
      title: 'Debt Payoff Schedule',
      description:
        debts.length > 0
          ? `${debts.length} active loans plus housing commitments`
          : 'No non-mortgage loans tracked',
      metric: `${formatMoney(monthlyDebtPayments, currency)}/mo`,
      page: 'debt',
    },
    {
      type: 'savings',
      title: 'Emergency Runway',
      description: `${formatMoney(liquidSavings, currency)} in liquid cash & savings accounts`,
      metric: `${emergencyMonths.toFixed(1)} mo`,
      page: 'investments',
    },
  ];

  const balanceSheetRows: { label: string; value: number; tone: 'asset' | 'debt'; page: Page }[] = [
    { label: 'Real Estate', value: totalPropertyValue, tone: 'asset', page: 'mortgage' },
    { label: 'Investments & Savings', value: totalInvestmentsValue, tone: 'asset', page: 'investments' },
    { label: 'Live Mortgages', value: -totalLiveMortgageBalance, tone: 'debt', page: 'mortgage' },
    { label: 'Loans & Credit Cards', value: -(totalLoansBalance + totalCreditBalance), tone: 'debt', page: 'debt' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Dashboard"
        subtitle={`${preferences.householdName} · ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`}
        icon={LayoutDashboard}
        accent="blue"
        actions={
          <button
            type="button"
            onClick={() => onNavigate?.('summary')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Full Family Summary</span>
          </button>
        }
      />

      {/* Deficit Status Banner (shown only when outflows exceed effective income) */}
      {cashFlow.isDeficit && (
        <div
          role="alert"
          className="p-4 bg-red-50/90 dark:bg-red-950/40 border border-red-200 dark:border-red-900/80 rounded-xl flex flex-col sm:flex-row sm:items-center gap-3.5"
        >
          <div className="w-9 h-9 bg-red-600 rounded-lg flex items-center justify-center shrink-0" aria-hidden="true">
            <AlertTriangle className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-red-950 dark:text-red-100 tabular-nums">
              Monthly Deficit: -{formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo ({formatMoney(cashFlow.annualNetCashFlow, currency)}/yr)
            </p>
            <p className="text-xs sm:text-sm text-red-800 dark:text-red-300 mt-0.5 tabular-nums">
              Outflows ({formatMoney(totalMonthlyOutflow, currency)}) exceed{' '}
              {preferences.useNetIncome ? 'after-tax take-home income' : 'gross income'} ({formatMoney(monthlyIncome, currency)}).
              {cashFlow.deficitRunwayMonths !== null
                ? ` Liquid runway: ~${cashFlow.deficitRunwayMonths.toFixed(1)} months.`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('summary')}
            className="px-3.5 py-2 bg-red-600 text-white text-xs sm:text-sm rounded-lg font-semibold hover:bg-red-700 transition-colors shrink-0"
          >
            Review Deficit Plan
          </button>
        </div>
      )}

      {/* Executive KPI Strip — 4 non-duplicated, tabular-nums metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Net Worth
            </span>
            <Scale className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-2">
            {formatMoney(netWorth, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {formatMoney(totalAssets, currency)} assets · {formatMoney(totalDebts, currency)} debt
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus'}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums ${
                cashFlow.isDeficit
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              {cashFlow.isDeficit ? (
                <TrendingDown className="w-3 h-3" aria-hidden="true" />
              ) : (
                <TrendingUp className="w-3 h-3" aria-hidden="true" />
              )}
              {savingsRate.toFixed(0)}%
            </span>
          </div>
          <p
            className={`text-2xl font-bold tabular-nums mt-2 ${
              cashFlow.isDeficit
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {monthlySurplus > 0 ? '+' : ''}
            {formatMoney(monthlySurplus, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {formatMoney(cashFlow.annualNetCashFlow, currency)}/yr projected net
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {preferences.useNetIncome ? 'Net Income / Mo' : 'Gross Income / Mo'}
            </span>
            <Wallet className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-2">
            {formatMoney(monthlyIncome, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {preferences.useNetIncome
              ? `After ${preferences.effectiveTaxRate}% est. tax · ${income.length} sources`
              : `${income.length} active income sources`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Monthly Outflows
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums ${
                debtRatio < 60
                  ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {debtRatio.toFixed(0)}% D/A
            </span>
          </div>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-2">
            {formatMoney(totalMonthlyOutflow, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            Housing {formatMoney(cashFlow.housingMonthly, currency)} · Bills {formatMoney(cashFlow.recurringBillsMonthly, currency)}
          </p>
        </div>
      </div>

      {/* Primary Analytics Row: Cash Flow Trend + Balance Sheet Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="Income vs. Outflows"
          subtitle="6-month household cash flow trajectory"
          className="lg:col-span-8"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate?.('budget')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              Open Budget <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          }
        >
          <div className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashFlowData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashIncomeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="dashExpenseFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#DC2626" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#DC2626" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Area
                  type="monotone"
                  dataKey="income"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#dashIncomeFill)"
                  name={preferences.useNetIncome ? 'Net Income' : 'Gross Income'}
                />
                <Area
                  type="monotone"
                  dataKey="expenses"
                  stroke="#DC2626"
                  strokeWidth={2}
                  fill="url(#dashExpenseFill)"
                  name="Total Outflows"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Balance Sheet Summary (replaces duplicated dark Net Worth card) */}
        <Card
          title="Balance Sheet"
          subtitle="Live assets vs. amortized liabilities"
          className="lg:col-span-4"
        >
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                <span>Assets ({assetSharePct.toFixed(0)}%)</span>
                <span>Liabilities ({(100 - assetSharePct).toFixed(0)}%)</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, assetSharePct))}%` }}
                />
                <div
                  className="h-full bg-red-500/80 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, 100 - assetSharePct))}%` }}
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {balanceSheetRows.map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => onNavigate?.(row.page)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors group"
                >
                  <span className="text-sm text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white">
                    {row.label}
                  </span>
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      row.tone === 'asset'
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatMoney(row.value, currency)}
                  </span>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Net Worth
              </span>
              <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {formatMoney(netWorth, currency)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Allocation & Debt Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Asset Allocation" subtitle="Real estate, investments, and liquid cash">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={assetBreakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {assetBreakdown.map((entry, index) => (
                      <Cell key={`asset-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3">
              {assetBreakdown.map((item) => {
                const share = totalAssets > 0 ? (item.value / totalAssets) * 100 : 0;
                return (
                  <div key={item.name} className="flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(item.value, currency)}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {share.toFixed(0)}%
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card title="Liability Distribution" subtitle="Live mortgage balances, loans, and cards">
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={debtBreakdown} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  width={108}
                />
                <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={22}>
                  {debtBreakdown.map((entry, index) => (
                    <Cell key={`debt-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            {debtBreakdown.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5 tabular-nums">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span>{item.name}:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatMoney(item.value, currency)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Health Score & Financial Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card title="Financial Health Score" subtitle="Live portfolio composite" className="lg:col-span-4">
          <div className="flex items-center gap-5">
            <div className="relative w-24 h-24 shrink-0">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="42" className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="9" fill="none" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  stroke={healthScore >= 80 ? '#059669' : healthScore >= 60 ? '#2563EB' : '#D97706'}
                  strokeWidth="9"
                  fill="none"
                  strokeDasharray={`${(healthScore / 100) * 263.89} 263.89`}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{healthScore}</span>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">/ 100</span>
              </div>
            </div>
            <div className="flex-1 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Credit Utilization</span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {creditUtilization.toFixed(0)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Debt-to-Asset</span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {debtRatio.toFixed(0)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Emergency Fund</span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {emergencyMonths.toFixed(1)} mo
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{healthScore >= 80 ? 'Strong Standing' : healthScore >= 60 ? 'Good Progress' : 'Needs Attention'}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card
          title="Financial Goals"
          subtitle="Track household savings milestones"
          className="lg:col-span-8"
          headerAction={
            <button
              type="button"
              onClick={() => {
                setEditingGoalId(null);
                setNewGoal({ name: '', target: '', current: '', color: '#2563EB' });
                setShowAddGoal(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Goal
            </button>
          }
        >
          <div className="space-y-4">
            {goals.map((goal) => {
              const currentAmount =
                goal.linkedType === 'savings'
                  ? investments.reduce(
                      (sum, i) => (i.type === 'savings' ? sum + (parseFloat(i.value) || 0) : sum),
                      0
                    )
                  : goal.linkedType === 'investments'
                  ? investments.reduce(
                      (sum, i) => (i.type !== 'savings' ? sum + (parseFloat(i.value) || 0) : sum),
                      0
                    )
                  : parseFloat(goal.current) || 0;
              const targetAmount = parseFloat(goal.target) || 1;
              const progress = Math.min(100, (currentAmount / targetAmount) * 100);
              return (
                <div key={goal.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">
                        {goal.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoalId(goal.id);
                          setNewGoal({
                            name: goal.name,
                            target: goal.target,
                            current: currentAmount.toString(),
                            color: goal.color,
                          });
                          setShowAddGoal(true);
                        }}
                        className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded transition-colors"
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
                    <span className="text-xs sm:text-sm tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      <strong className="font-semibold text-slate-900 dark:text-white">
                        {formatMoney(currentAmount, currency)}
                      </strong>{' '}
                      / {formatMoney(targetAmount, currency)} ({progress.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${progress}%`, backgroundColor: goal.color }}
                    />
                  </div>
                </div>
              );
            })}
            {goals.length === 0 && (
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                No financial goals yet. Click &ldquo;Add Goal&rdquo; to set a household target.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Row: Priority Insights + Even 4-Tile Quick Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title="Priority Insights"
          subtitle="Live signals calculated from your accounts"
          className="lg:col-span-7"
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800 -my-1">
            {priorityInsights.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onNavigate?.(item.page)}
                className="w-full py-3.5 px-2 -mx-2 rounded-lg flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors group"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    item.type === 'mortgage'
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : item.type === 'credit'
                      ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                      : item.type === 'debt'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                  aria-hidden="true"
                >
                  {item.type === 'mortgage' && <Building2 className="w-4 h-4" />}
                  {item.type === 'credit' && <CreditCard className="w-4 h-4" />}
                  {item.type === 'debt' && <Target className="w-4 h-4" />}
                  {item.type === 'savings' && <PiggyBank className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{item.description}</p>
                </div>
                <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md shrink-0">
                  {item.metric}
                </span>
                <ArrowUpRight
                  className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </Card>

        <Card title="Quick Jump" subtitle="Open any planning module" className="lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            {[
              { page: 'mortgage' as Page, title: 'Mortgages', desc: 'Amortization & PITI', icon: Building2 },
              { page: 'budget' as Page, title: 'Budget & Bills', desc: 'Monthly cash flow', icon: PieChartIcon },
              { page: 'debt' as Page, title: 'Debt Payoff', desc: 'Avalanche & Snowball', icon: Target },
              { page: 'investments' as Page, title: 'Investments', desc: 'Portfolio & runway', icon: TrendingUp },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.page}
                  type="button"
                  onClick={() => onNavigate?.(action.page)}
                  className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-700 text-left transition-colors group"
                >
                  <div
                    className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 mb-3 transition-colors"
                    aria-hidden="true"
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{action.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{action.desc}</p>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Add / Edit Goal Modal */}
      <Modal
        isOpen={showAddGoal}
        onClose={() => {
          setShowAddGoal(false);
          setEditingGoalId(null);
        }}
        title={editingGoalId ? 'Edit Financial Goal' : 'Add Financial Goal'}
        subtitle="Track progress toward a custom savings or investment target"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddGoal(false);
                setEditingGoalId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!newGoal.name || !newGoal.target) return;
                const existing = goals.find((g) => g.id === editingGoalId);
                const payload = {
                  name: newGoal.name,
                  target: newGoal.target,
                  current: newGoal.current || '0',
                  color: newGoal.color,
                  linkedType:
                    existing?.linkedType && existing.linkedType !== 'custom' && newGoal.current === existing.current
                      ? existing.linkedType
                      : ('custom' as const),
                };
                if (editingGoalId) {
                  await updateGoal(editingGoalId, payload);
                } else {
                  await addGoal(payload);
                }
                setEditingGoalId(null);
                setNewGoal({ name: '', target: '', current: '', color: '#2563EB' });
                setShowAddGoal(false);
              }}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
            >
              {editingGoalId ? 'Save Changes' : 'Save Goal'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="goal-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Goal Name
            </label>
            <input
              id="goal-name"
              type="text"
              placeholder="e.g., House Down Payment"
              value={newGoal.name}
              onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="goal-current" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Current Saved
              </label>
              <input
                id="goal-current"
                type="number"
                placeholder="5000"
                value={newGoal.current}
                onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label htmlFor="goal-target" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Target Amount
              </label>
              <input
                id="goal-target"
                type="number"
                placeholder="50000"
                value={newGoal.target}
                onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Dashboard;
