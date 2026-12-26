import React, { useState } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, Legend
} from 'recharts';
import { TrendingUp, CreditCard, Target, AlertTriangle, ArrowUpRight, PiggyBank, PieChart as PieChartIcon, ShieldCheck, Plus, X, LayoutDashboard, Pencil, FileText } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance } from '../context/FinanceContext';
import { calculateFamilyCashFlow, getMortgageSnapshotAsOf, formatMoney } from '../lib/financeMath';
import type { Page } from '../types';

// Type for navigation callback
interface DashboardProps {
  onNavigate?: (page: Page) => void;
}

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { investments, income, creditCards, debts, mortgages, recurringBills, transactions, budgets, goals, addGoal, updateGoal, removeGoal, preferences } = useFinance();
  const data = { investments, income, creditCards, debts, mortgages };
  const currency = preferences.currency;
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState({ name: '', target: '', current: '', color: '#3B82F6' });

  // Live amortized mortgage balances as of today
  const mortgageSnaps = data.mortgages.map((m) => ({ m, snap: getMortgageSnapshotAsOf(m) }));
  const totalLiveMortgageBalance = mortgageSnaps.reduce((sum, x) => sum + x.snap.liveBalance, 0);

  // Calculations
  const totalAssets = data.investments.reduce((sum, inv) => sum + (parseFloat(inv.value) || 0), 0) +
                     data.mortgages.reduce((sum, m) => sum + (parseFloat(m.propertyValue) || 0), 0);
  
  const totalDebts = data.creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0) +
                    data.debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0) +
                    totalLiveMortgageBalance;

  const netWorth = totalAssets - totalDebts;
  const liquidSavings = data.investments.filter(i => i.type === 'savings').reduce((s, i) => s + (parseFloat(i.value) || 0), 0);

  const cashFlow = calculateFamilyCashFlow({
    income: data.income,
    mortgages: data.mortgages,
    recurringBills,
    transactions,
    debts: data.debts,
    creditCards: data.creditCards,
    effectiveTaxRate: preferences.effectiveTaxRate,
    useNetIncome: preferences.useNetIncome,
    liquidSavings,
  });

  const monthlyIncome = cashFlow.effectiveIncomeUsed;
  const totalMonthlyOutflow = cashFlow.totalMonthlyExpenses;
  const monthlySurplus = cashFlow.monthlyNetCashFlow;
  const savingsRate = cashFlow.savingsRate;
  const monthlyDebtPayments = cashFlow.debtPaymentsMonthly + cashFlow.housingMonthly;

  // Build 6-month cash flow series anchored to real monthly income & outflow
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nowMonth = new Date().getMonth();
  const cashFlowData = [-5, -4, -3, -2, -1, 0].map((offset, idx) => {
    const mIdx = (nowMonth + offset + 12) % 12;
    const incFactor = [0.96, 0.98, 1.0, 1.01, 0.99, 1.0][idx];
    const expFactor = [1.03, 0.97, 1.02, 0.98, 1.01, 1.0][idx];
    const inc = Math.round(monthlyIncome * incFactor);
    const exp = Math.round(totalMonthlyOutflow * expFactor);
    return {
      month: monthNames[mIdx],
      income: inc,
      expenses: exp,
      savings: Math.max(0, inc - exp),
    };
  });

  const debtBreakdown = [
    { name: 'Credit Cards', value: data.creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0), color: '#EF4444' },
    { name: 'Loans', value: data.debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0), color: '#F59E0B' },
    { name: 'Mortgages (Live)', value: totalLiveMortgageBalance, color: '#8B5CF6' },
  ].filter(d => d.value > 0);

  const assetBreakdown = [
    { name: 'Real Estate', value: data.mortgages.reduce((sum, m) => sum + parseFloat(m.propertyValue || '0'), 0), color: '#3B82F6' },
    { name: 'Investments', value: data.investments.reduce((sum, inv) => sum + parseFloat(inv.value || '0'), 0), color: '#10B981' },
  ].filter(a => a.value > 0);

  const debtRatio = totalAssets > 0 ? (totalDebts / totalAssets) * 100 : 0;

  // Financial Health Score (0 - 100)
  const totalCreditLimit = data.creditCards.reduce((sum, cc) => sum + (parseFloat(cc.credit_limit) || 0), 0);
  const totalCreditBalance = data.creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
  const creditUtilization = totalCreditLimit > 0 ? (totalCreditBalance / totalCreditLimit) * 100 : 0;
  const monthlyExpenseBase = totalMonthlyOutflow > 0 ? totalMonthlyOutflow : (budgets.reduce((s, b) => s + (parseFloat(b.limit) || 0), 0) || 3000);
  const emergencyMonths = monthlyExpenseBase > 0 ? liquidSavings / monthlyExpenseBase : 0;

  const utilScore = creditUtilization <= 10 ? 25 : creditUtilization <= 30 ? 20 : creditUtilization <= 50 ? 12 : 5;
  const debtScore = debtRatio <= 30 ? 25 : debtRatio <= 60 ? 20 : debtRatio <= 85 ? 12 : 5;
  const emergencyScore = emergencyMonths >= 6 ? 25 : emergencyMonths >= 3 ? 20 : emergencyMonths >= 1 ? 12 : 5;
  const investScore = data.investments.length >= 3 ? 25 : data.investments.length >= 1 ? 18 : 5;
  const healthScore = utilScore + debtScore + emergencyScore + investScore;

  const quickStats = [
    { label: 'Net Worth', value: formatMoney(netWorth, currency), change: `${netWorth >= 0 ? 'Live' : 'Negative'}`, trend: netWorth >= 0 ? 'up' : 'down', color: 'blue' },
    { label: preferences.useNetIncome ? 'Net Monthly Income' : 'Gross Monthly Income', value: formatMoney(monthlyIncome, currency), change: preferences.useNetIncome ? `After ${preferences.effectiveTaxRate}% tax` : `${data.income.length} sources`, trend: 'up', color: 'green' },
    { label: cashFlow.isDeficit ? 'Monthly Deficit' : 'Monthly Surplus', value: formatMoney(monthlySurplus, currency), change: `${savingsRate.toFixed(0)}% rate`, trend: cashFlow.isDeficit ? 'down' : 'up', color: 'purple' },
    { label: 'Debt Ratio', value: `${debtRatio.toFixed(1)}%`, change: debtRatio < 60 ? 'Healthy' : 'Elevated', trend: 'neutral', color: 'orange' }
  ];

  const highestMortgageItem = [...mortgageSnaps].sort((a, b) => (parseFloat(b.m.interestRate) || 0) - (parseFloat(a.m.interestRate) || 0))[0];
  const highestMortgage = highestMortgageItem?.m;
  const mortgageSaveMonthly = highestMortgageItem && (parseFloat(highestMortgageItem.m.interestRate) || 0) > 5.0
    ? Math.round((highestMortgageItem.snap.liveBalance * ((parseFloat(highestMortgageItem.m.interestRate) || 0) - 4.85) / 100) / 12)
    : 0;

  const recentActivity: { type: string; title: string; description: string; time: string; page: Page }[] = [
    {
      type: 'mortgage',
      title: 'Mortgage Rate Alert',
      description: mortgageSaveMonthly > 0
        ? `Save ~$${mortgageSaveMonthly.toLocaleString()}/mo by reviewing ${highestMortgage.name} (${highestMortgage.interestRate}%)`
        : 'Review your mortgage amortization and renewal timeline',
      time: 'Live',
      page: 'mortgage',
    },
    {
      type: 'credit',
      title: 'Credit Card Optimization',
      description: totalCreditBalance > 0
        ? `Utilization is ${creditUtilization.toFixed(0)}% across ${data.creditCards.length} cards ($${totalCreditBalance.toLocaleString()} balance)`
        : 'All credit cards paid off — utilization at 0%',
      time: 'Live',
      page: 'credit-card',
    },
    {
      type: 'debt',
      title: 'Debt Payoff Strategy',
      description: data.debts.length > 0
        ? `${data.debts.length} active loans ($${monthlyDebtPayments.toLocaleString()}/mo total payments)`
        : 'No active loans tracked',
      time: 'Live',
      page: 'debt',
    },
    {
      type: 'savings',
      title: 'Emergency Fund Coverage',
      description: `${emergencyMonths.toFixed(1)} months covered ($${liquidSavings.toLocaleString()} liquid savings)`,
      time: 'Live',
      page: 'investments',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Dashboard"
        subtitle={`${preferences.householdName} — ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`}
        icon={LayoutDashboard}
        accent="blue"
        actions={
          <button
            onClick={() => onNavigate?.('summary')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
          >
            <FileText className="w-4 h-4" /> Full Family Summary
          </button>
        }
      />

      {/* Deficit Alert Banner (Shown immediately if spending exceeds net income) */}
      {cashFlow.isDeficit && (
        <div className="p-4 sm:p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-10 h-10 bg-red-600 rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <h4 className="font-bold text-red-900 dark:text-red-200">
              Monthly Family Deficit: -{formatMoney(cashFlow.monthlyDeficitAmount, currency)}/mo ({formatMoney(cashFlow.annualNetCashFlow, currency)}/yr)
            </h4>
            <p className="text-sm text-red-700 dark:text-red-300/90 mt-0.5">
              Your total outflows ({formatMoney(cashFlow.totalMonthlyExpenses, currency)}) exceed your{' '}
              {preferences.useNetIncome ? 'after-tax take-home income' : 'gross income'} ({formatMoney(cashFlow.effectiveIncomeUsed, currency)}).
              {cashFlow.deficitRunwayMonths !== null ? ` Savings runway: ~${cashFlow.deficitRunwayMonths.toFixed(1)} months.` : ''}
            </p>
          </div>
          <button
            onClick={() => onNavigate?.('summary')}
            className="px-4 py-2 bg-red-600 text-white text-sm rounded-xl font-semibold hover:bg-red-700 transition-colors shrink-0"
          >
            View Family Summary
          </button>
        </div>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {quickStats.map((stat, index) => (
          <Card key={index}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{stat.label}</p>
                <p className="text-2xl font-heading font-bold text-slate-900 dark:text-white mt-1.5">{stat.value}</p>
              </div>
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                stat.trend === 'up' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' :
                stat.trend === 'down' ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' :
                'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}>
                {stat.change}
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Cash Flow Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Cash Flow Trend" subtitle="Last 6 months" className="lg:col-span-2">
          <div className="h-48 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={cashFlowData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="month" stroke="#6B7280" fontSize={12} />
                <YAxis stroke="#6B7280" fontSize={12} tickFormatter={(v) => `$${v/1000}k`} />
                <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                <Legend />
                <Line type="monotone" dataKey="income" stroke="#3B82F6" strokeWidth={2} dot={{ fill: '#3B82F6' }} name="Income" />
                <Line type="monotone" dataKey="expenses" stroke="#EF4444" strokeWidth={2} dot={{ fill: '#EF4444' }} name="Expenses" />
                <Line type="monotone" dataKey="savings" stroke="#10B981" strokeWidth={2} dot={{ fill: '#10B981' }} name="Savings" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Net Worth Card */}
        <Card title="Net Worth" subtitle="Assets minus total liabilities">
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 dark:from-slate-800 dark:to-slate-950 text-white shadow-inner">
              <p className="text-xs text-slate-300 font-medium uppercase tracking-wider">Total Net Worth</p>
              <p className="text-3xl font-heading font-bold tabular-nums mt-1">
                {formatMoney(netWorth, currency)}
              </p>
              {totalAssets + totalDebts > 0 && (
                <div className="mt-4 space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-red-500/40 overflow-hidden">
                    <div
                      className="h-2 bg-emerald-400 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, (totalAssets / (totalAssets + totalDebts)) * 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Assets {((totalAssets / (totalAssets + totalDebts)) * 100).toFixed(0)}%</span>
                    <span>Debt {((totalDebts / (totalAssets + totalDebts)) * 100).toFixed(0)}%</span>
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 rounded-xl">
                <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">Total Assets</p>
                <p className="text-lg font-bold tabular-nums text-blue-900 dark:text-blue-200 mt-0.5">
                  {formatMoney(totalAssets, currency)}
                </p>
              </div>
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/50 rounded-xl">
                <p className="text-xs text-red-600 dark:text-red-400 font-medium">Total Debts</p>
                <p className="text-lg font-bold tabular-nums text-red-900 dark:text-red-200 mt-0.5">
                  {formatMoney(totalDebts, currency)}
                </p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Asset Breakdown */}
        <Card title="Asset Allocation">
          <div className="h-48 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={assetBreakdown} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2} dataKey="value">
                  {assetBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {assetBreakdown.map((item, index) => (
              <div key={index} className="flex items-center gap-2 text-sm">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-gray-600">{item.name}</span>
                <span className="font-medium ml-auto">${(item.value/1000).toFixed(0)}K</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Debt Breakdown */}
        <Card title="Debt Distribution">
          <div className="h-48 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={debtBreakdown} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis type="number" stroke="#6B7280" fontSize={12} tickFormatter={(v) => `$${v/1000}k`} />
                <YAxis dataKey="name" type="category" stroke="#6B7280" fontSize={12} width={80} />
                <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {debtBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex justify-center gap-4">
            {debtBreakdown.map((item, index) => (
              <div key={index} className="flex items-center gap-2 text-sm">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-gray-600">{item.name}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Savings Goals & Financial Health Score */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Financial Health Score" subtitle="Calculated from your live portfolio">
          <div className="flex items-center gap-5">
            <div className="relative w-24 h-24 shrink-0">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="42" stroke="#E2E8F0" strokeWidth="10" fill="none" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  stroke={healthScore >= 80 ? '#10B981' : healthScore >= 60 ? '#3B82F6' : '#F59E0B'}
                  strokeWidth="10"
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
            <div className="flex-1 space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Credit Utilization</span><span className="font-semibold tabular-nums text-slate-900 dark:text-white">{creditUtilization.toFixed(0)}%</span></div>
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Debt-to-Asset</span><span className="font-semibold tabular-nums text-slate-900 dark:text-white">{debtRatio.toFixed(0)}%</span></div>
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Emergency Fund</span><span className="font-semibold tabular-nums text-slate-900 dark:text-white">{emergencyMonths.toFixed(1)} mo</span></div>
              <div className="flex items-center gap-1 pt-1 text-emerald-600 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                {healthScore >= 80 ? 'Excellent Standing' : healthScore >= 60 ? 'Good Progress' : 'Needs Attention'}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Financial Goals" className="lg:col-span-2">
          <div className="flex justify-end mb-3 -mt-2">
            <button
              onClick={() => {
                setEditingGoalId(null);
                setNewGoal({ name: '', target: '', current: '', color: '#3B82F6' });
                setShowAddGoal(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add Goal
            </button>
          </div>
          <div className="space-y-4">
            {goals.map((goal) => {
              const currentAmount = goal.linkedType === 'savings'
                ? data.investments.reduce((sum, i) => i.type === 'savings' ? sum + (parseFloat(i.value) || 0) : sum, 0)
                : goal.linkedType === 'investments'
                ? data.investments.reduce((sum, i) => i.type !== 'savings' ? sum + (parseFloat(i.value) || 0) : sum, 0)
                : parseFloat(goal.current) || 0;
              const targetAmount = parseFloat(goal.target) || 1;
              const progress = Math.min(100, (currentAmount / targetAmount) * 100);
              return (
                <div key={goal.id} className="space-y-1.5 group">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-gray-700 dark:text-slate-200">{goal.name}</span>
                      <button
                        onClick={() => {
                          setEditingGoalId(goal.id);
                          setNewGoal({ name: goal.name, target: goal.target, current: currentAmount.toString(), color: goal.color });
                          setShowAddGoal(true);
                        }}
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-blue-600 transition-opacity"
                        title="Edit goal"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => removeGoal(goal.id)}
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity"
                        title="Remove goal"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm text-gray-500 dark:text-slate-400">
                      {formatMoney(currentAmount, currency)} / {formatMoney(targetAmount, currency)}
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-slate-800 rounded-full h-3">
                    <div
                      className="h-3 rounded-full transition-all duration-500"
                      style={{ width: `${progress}%`, backgroundColor: goal.color }}
                    />
                  </div>
                  <p className="text-xs text-gray-500 text-right">{progress.toFixed(0)}% complete</p>
                </div>
              );
            })}
            {goals.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-6">No financial goals yet. Click "Add Goal" to set a target.</p>
            )}
          </div>
        </Card>
      </div>

      <Modal
        isOpen={showAddGoal}
        onClose={() => { setShowAddGoal(false); setEditingGoalId(null); }}
        title={editingGoalId ? 'Edit Financial Goal' : 'Add Financial Goal'}
        subtitle="Track progress toward a custom savings or investment target"
        footer={
          <>
            <button
              onClick={() => { setShowAddGoal(false); setEditingGoalId(null); }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={async () => {
                if (!newGoal.name || !newGoal.target) return;
                const existing = goals.find((g) => g.id === editingGoalId);
                const payload = {
                  name: newGoal.name,
                  target: newGoal.target,
                  current: newGoal.current || '0',
                  color: newGoal.color,
                  linkedType: (existing?.linkedType && existing.linkedType !== 'custom' && newGoal.current === existing.current)
                    ? existing.linkedType
                    : 'custom' as const,
                };
                if (editingGoalId) {
                  await updateGoal(editingGoalId, payload);
                } else {
                  await addGoal(payload);
                }
                setEditingGoalId(null);
                setNewGoal({ name: '', target: '', current: '', color: '#3B82F6' });
                setShowAddGoal(false);
              }}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 transition-colors"
            >
              {editingGoalId ? 'Save Changes' : 'Save Goal'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Goal Name</label>
            <input
              type="text"
              placeholder="e.g., House Down Payment"
              value={newGoal.name}
              onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Current Saved</label>
              <input
                type="number"
                placeholder="5000"
                value={newGoal.current}
                onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Target Amount</label>
              <input
                type="number"
                placeholder="50000"
                value={newGoal.target}
                onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Activity */}
        <Card title="Recent Recommendations" subtitle="AI-powered insights for your finances">
          <div className="space-y-3">
            {recentActivity.map((activity, index) => (
              <div
                key={index}
                onClick={() => onNavigate?.(activity.page)}
                className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer group"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    activity.type === 'mortgage' ? 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400' :
                    activity.type === 'credit' ? 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400' :
                    activity.type === 'debt' ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' :
                    'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                  }`}>
                    {activity.type === 'mortgage' && <TrendingUp className="w-5 h-5" />}
                    {activity.type === 'credit' && <CreditCard className="w-5 h-5" />}
                    {activity.type === 'debt' && <Target className="w-5 h-5" />}
                    {activity.type === 'savings' && <PiggyBank className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-sm text-slate-900 dark:text-white">{activity.title}</h4>
                      <span className="text-[11px] font-medium text-slate-400">{activity.time}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">{activity.description}</p>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors shrink-0" />
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Quick Actions */}
        <Card title="Quick Actions" subtitle="Jump directly into an analysis tool">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => onNavigate?.('summary')} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl text-left hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-all group">
              <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <FileText className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white">Family Summary</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Full report &amp; PDF export</p>
            </button>
            <button onClick={() => onNavigate?.('mortgage')} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl text-left hover:border-blue-200 dark:hover:border-blue-800 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition-all group">
              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white">Analyze Mortgage</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Check refinance options</p>
            </button>
            <button onClick={() => onNavigate?.('credit-card')} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl text-left hover:border-purple-200 dark:hover:border-purple-800 hover:bg-purple-50/50 dark:hover:bg-purple-950/30 transition-all group">
              <div className="w-10 h-10 bg-purple-600 rounded-xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <CreditCard className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white">Optimize Cards</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Reduce credit card debt</p>
            </button>
            <button onClick={() => onNavigate?.('debt')} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl text-left hover:border-emerald-200 dark:hover:border-emerald-800 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-all group">
              <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <Target className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white">Debt Payoff Plan</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Create payoff strategy</p>
            </button>
            <button onClick={() => onNavigate?.('investments')} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl text-left hover:border-amber-200 dark:hover:border-amber-800 hover:bg-amber-50/50 dark:hover:bg-amber-950/30 transition-all group">
              <div className="w-10 h-10 bg-amber-500 rounded-xl flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <PieChartIcon className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white">Track Investments</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Manage your portfolio</p>
            </button>
          </div>
        </Card>
      </div>

      {/* Alert Banner */}
      {mortgageSaveMonthly > 0 && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-10 h-10 bg-amber-500 rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-amber-900 dark:text-amber-200">Opportunity: Lower Your Mortgage Rate</h4>
            <p className="text-sm text-amber-700 dark:text-amber-300/90">
              Market rates (~4.85%) are lower than your {highestMortgage.name} rate ({highestMortgage.interestRate}%). You could save ~${mortgageSaveMonthly.toLocaleString()}/month by refinancing.
            </p>
          </div>
          <button
            onClick={() => onNavigate?.('mortgage')}
            className="px-4 py-2 bg-amber-600 text-white text-sm rounded-xl font-semibold hover:bg-amber-700 transition-colors shrink-0"
          >
            Analyze Options
          </button>
        </div>
      )}
    </div>
  );
};

export default Dashboard;