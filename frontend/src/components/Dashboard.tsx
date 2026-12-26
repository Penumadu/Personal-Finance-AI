import React, { useState } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, Legend
} from 'recharts';
import { TrendingUp, CreditCard, Target, AlertTriangle, ArrowUpRight, PiggyBank, PieChart as PieChartIcon, ShieldCheck, Plus, X } from 'lucide-react';
import Card from './ui/Card';
import { useFinance } from '../context/FinanceContext';
import { getMonthlyIncome, getMonthlyExpenses, formatMoney } from '../lib/financeMath';
import type { Page } from './AIInsights';

// Type for navigation callback
interface DashboardProps {
  onNavigate?: (page: Page) => void;
}

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { investments, income, creditCards, debts, mortgages, transactions, budgets, goals, addGoal, removeGoal, preferences } = useFinance();
  const data = { investments, income, creditCards, debts, mortgages };
  const currency = preferences.currency;
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [newGoal, setNewGoal] = useState({ name: '', target: '', current: '', color: '#3B82F6' });

  // Calculations
  const totalAssets = data.investments.reduce((sum, inv) => sum + parseFloat(inv.value || '0'), 0) +
                     data.mortgages.reduce((sum, m) => sum + parseFloat(m.propertyValue || '0'), 0);
  
  const totalDebts = data.creditCards.reduce((sum, cc) => sum + parseFloat(cc.balance || '0'), 0) +
                    data.debts.reduce((sum, d) => sum + parseFloat(d.balance || '0'), 0) +
                    data.mortgages.reduce((sum, m) => sum + parseFloat(m.currentBalance || '0'), 0);

  const netWorth = totalAssets - totalDebts;

  const monthlyIncome = getMonthlyIncome(data.income);
  const { totalMonthlyOutflow } = getMonthlyExpenses(transactions, data.mortgages, data.debts, data.creditCards, budgets);
  const monthlySurplus = monthlyIncome - totalMonthlyOutflow;
  const savingsRate = monthlyIncome > 0 ? (monthlySurplus / monthlyIncome) * 100 : 0;

  const monthlyDebtPayments = data.debts.reduce((sum, d) => sum + (parseFloat(d.minimum_payment) || 0), 0) +
                             data.mortgages.reduce((sum, m) => sum + (parseFloat(m.monthlyPayment) || 0), 0);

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
    { name: 'Credit Cards', value: data.creditCards.reduce((sum, cc) => sum + parseFloat(cc.balance || '0'), 0), color: '#EF4444' },
    { name: 'Loans', value: data.debts.reduce((sum, d) => sum + parseFloat(d.balance || '0'), 0), color: '#F59E0B' },
    { name: 'Mortgages', value: data.mortgages.reduce((sum, m) => sum + parseFloat(m.currentBalance || '0'), 0), color: '#8B5CF6' },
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
  const liquidSavings = data.investments.filter(i => i.type === 'savings').reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
  const monthlyBudgetTotal = budgets.reduce((s, b) => s + (parseFloat(b.limit) || 0), 0) || 3000;
  const emergencyMonths = monthlyBudgetTotal > 0 ? liquidSavings / monthlyBudgetTotal : 0;

  const utilScore = creditUtilization <= 10 ? 25 : creditUtilization <= 30 ? 20 : creditUtilization <= 50 ? 12 : 5;
  const debtScore = debtRatio <= 30 ? 25 : debtRatio <= 60 ? 20 : debtRatio <= 85 ? 12 : 5;
  const emergencyScore = emergencyMonths >= 6 ? 25 : emergencyMonths >= 3 ? 20 : emergencyMonths >= 1 ? 12 : 5;
  const investScore = data.investments.length >= 3 ? 25 : data.investments.length >= 1 ? 18 : 5;
  const healthScore = utilScore + debtScore + emergencyScore + investScore;

  const quickStats = [
    { label: 'Net Worth', value: formatMoney(netWorth, currency), change: `${netWorth >= 0 ? '+' : ''}Assets − Debt`, trend: netWorth >= 0 ? 'up' : 'down', color: 'blue' },
    { label: 'Monthly Income', value: formatMoney(monthlyIncome, currency), change: `${data.income.length} sources`, trend: 'up', color: 'green' },
    { label: 'Monthly Surplus', value: formatMoney(monthlySurplus, currency), change: `${savingsRate.toFixed(0)}% savings rate`, trend: monthlySurplus >= 0 ? 'up' : 'down', color: 'purple' },
    { label: 'Debt Ratio', value: `${debtRatio.toFixed(1)}%`, change: debtRatio < 60 ? 'Healthy' : 'Elevated', trend: 'neutral', color: 'orange' }
  ];

  const highestMortgage = [...data.mortgages].sort((a, b) => parseFloat(b.interestRate) - parseFloat(a.interestRate))[0];
  const mortgageSaveMonthly = highestMortgage && parseFloat(highestMortgage.interestRate) > 5.0
    ? Math.round((parseFloat(highestMortgage.currentBalance) * (parseFloat(highestMortgage.interestRate) - 4.85) / 100) / 12)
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
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Financial Dashboard</h1>
          <p className="text-gray-500 mt-1">
            Welcome back! Here's your financial overview — {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </p>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {quickStats.map((stat, index) => (
          <Card key={index} className={`bg-gradient-to-br ${
            stat.color === 'blue' ? 'from-blue-50/80 to-blue-100/50 border-blue-100' :
            stat.color === 'green' ? 'from-emerald-50/80 to-emerald-100/50 border-emerald-100' :
            stat.color === 'purple' ? 'from-indigo-50/80 to-indigo-100/50 border-indigo-100' :
            'from-amber-50/80 to-amber-100/50 border-amber-100'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{stat.label}</p>
                <p className="text-2xl font-bold mt-1">{stat.value}</p>
              </div>
              <span className={`text-sm font-medium ${
                stat.trend === 'up' ? 'text-green-600' :
                stat.trend === 'down' ? 'text-red-600' : 'text-gray-600'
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
                <Tooltip formatter={(value: number) => `$${value.toLocaleString()}`} />
                <Legend />
                <Line type="monotone" dataKey="income" stroke="#3B82F6" strokeWidth={2} dot={{ fill: '#3B82F6' }} name="Income" />
                <Line type="monotone" dataKey="expenses" stroke="#EF4444" strokeWidth={2} dot={{ fill: '#EF4444' }} name="Expenses" />
                <Line type="monotone" dataKey="savings" stroke="#10B981" strokeWidth={2} dot={{ fill: '#10B981' }} name="Savings" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Net Worth Card */}
        <Card title="Net Worth">
          <div className="space-y-4">
            <div className="flex items-center justify-center p-6 bg-gradient-to-br from-green-50 to-green-100 rounded-xl">
              <div className="text-center">
                <p className="text-sm text-green-600 font-medium">Total Net Worth</p>
                <p className="text-3xl font-bold text-green-900 mt-1">
                  ${netWorth.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-blue-50 rounded-lg text-center">
                <p className="text-xs text-blue-600">Assets</p>
                <p className="text-lg font-bold text-blue-900">
                  ${(totalAssets/1000).toFixed(0)}K
                </p>
              </div>
              <div className="p-3 bg-red-50 rounded-lg text-center">
                <p className="text-xs text-red-600">Debts</p>
                <p className="text-lg font-bold text-red-900">
                  ${(totalDebts/1000).toFixed(0)}K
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
                <Tooltip formatter={(value: number) => `$${value.toLocaleString()}`} />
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
                <Tooltip formatter={(value: number) => `$${value.toLocaleString()}`} />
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
                <span className="text-2xl font-bold text-gray-900">{healthScore}</span>
                <span className="text-[10px] font-semibold text-gray-500 uppercase">/ 100</span>
              </div>
            </div>
            <div className="flex-1 space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-gray-500">Credit Utilization</span><span className="font-semibold">{creditUtilization.toFixed(0)}%</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Debt-to-Asset</span><span className="font-semibold">{debtRatio.toFixed(0)}%</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Emergency Fund</span><span className="font-semibold">{emergencyMonths.toFixed(1)} mo</span></div>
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
              onClick={() => setShowAddGoal(true)}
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
                        onClick={() => removeGoal(goal.id)}
                        className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity"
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

      {showAddGoal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Add Financial Goal</h3>
              <button onClick={() => setShowAddGoal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Goal Name</label>
                <input
                  type="text"
                  placeholder="e.g., House Down Payment"
                  value={newGoal.name}
                  onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Current Saved</label>
                  <input
                    type="number"
                    placeholder="5000"
                    value={newGoal.current}
                    onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Target Amount</label>
                  <input
                    type="number"
                    placeholder="50000"
                    value={newGoal.target}
                    onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <button
                onClick={async () => {
                  if (!newGoal.name || !newGoal.target) return;
                  await addGoal({
                    name: newGoal.name,
                    target: newGoal.target,
                    current: newGoal.current || '0',
                    color: newGoal.color,
                    linkedType: 'custom',
                  });
                  setNewGoal({ name: '', target: '', current: '', color: '#3B82F6' });
                  setShowAddGoal(false);
                }}
                className="w-full py-2.5 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-colors"
              >
                Save Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Activity */}
        <Card title="Recent Recommendations" subtitle="AI-powered insights for your finances">
          <div className="space-y-3">
            {recentActivity.map((activity, index) => (
              <div
                key={index}
                onClick={() => onNavigate?.(activity.page)}
                className="p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                    activity.type === 'mortgage' ? 'bg-blue-100 text-blue-600' :
                    activity.type === 'credit' ? 'bg-purple-100 text-purple-600' :
                    activity.type === 'debt' ? 'bg-green-100 text-green-600' :
                    'bg-orange-100 text-orange-600'
                  }`}>
                    {activity.type === 'mortgage' && <TrendingUp className="w-5 h-5" />}
                    {activity.type === 'credit' && <CreditCard className="w-5 h-5" />}
                    {activity.type === 'debt' && <Target className="w-5 h-5" />}
                    {activity.type === 'savings' && <PiggyBank className="w-5 h-5" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold">{activity.title}</h4>
                      <span className="text-xs text-gray-500">{activity.time}</span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">{activity.description}</p>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-gray-400" />
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Quick Actions */}
        <Card title="Quick Actions">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => onNavigate?.('mortgage')} className="p-4 bg-blue-50 rounded-lg text-left hover:bg-blue-100 transition-colors group">
              <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold">Analyze Mortgage</h4>
              <p className="text-xs text-gray-500 mt-1">Check refinance options</p>
            </button>
            <button onClick={() => onNavigate?.('credit-card')} className="p-4 bg-purple-50 rounded-lg text-left hover:bg-purple-100 transition-colors group">
              <div className="w-10 h-10 bg-purple-500 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <CreditCard className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold">Optimize Cards</h4>
              <p className="text-xs text-gray-500 mt-1">Reduce credit card debt</p>
            </button>
            <button onClick={() => onNavigate?.('debt')} className="p-4 bg-green-50 rounded-lg text-left hover:bg-green-100 transition-colors group">
              <div className="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <Target className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold">Debt Payoff Plan</h4>
              <p className="text-xs text-gray-500 mt-1">Create payoff strategy</p>
            </button>
            <button onClick={() => onNavigate?.('investments')} className="p-4 bg-orange-50 rounded-lg text-left hover:bg-orange-100 transition-colors group">
              <div className="w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <PieChartIcon className="w-5 h-5 text-white" />
              </div>
              <h4 className="font-semibold">Track Investments</h4>
              <p className="text-xs text-gray-500 mt-1">Manage your portfolio</p>
            </button>
          </div>
        </Card>
      </div>

      {/* Alert Banner */}
      {mortgageSaveMonthly > 0 && (
        <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-10 h-10 bg-yellow-500 rounded-full flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-yellow-900">Opportunity: Lower Your Mortgage Rate</h4>
            <p className="text-sm text-yellow-700">
              Market rates (~4.85%) are lower than your {highestMortgage.name} rate ({highestMortgage.interestRate}%). You could save ~${mortgageSaveMonthly.toLocaleString()}/month by refinancing.
            </p>
          </div>
          <button
            onClick={() => onNavigate?.('mortgage')}
            className="px-4 py-2 bg-yellow-600 text-white rounded-lg font-medium hover:bg-yellow-700 transition-colors shrink-0"
          >
            Analyze Options
          </button>
        </div>
      )}
    </div>
  );
};

export default Dashboard;