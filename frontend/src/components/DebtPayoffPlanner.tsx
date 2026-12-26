import React, { useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Target, DollarSign, TrendingUp, Calendar, Plus, Trophy, X, Pencil } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, DebtItem } from '../context/FinanceContext';
import { formatMoney } from '../lib/financeMath';

type Debt = DebtItem;

const simulatePayoff = (debts: Debt[], monthlyBudget: number, strategy: 'avalanche' | 'snowball') => {
  const sortedDebts = [...debts].sort((a, b) => {
    if (strategy === 'avalanche') {
      return (parseFloat(b.interest_rate) || 0) - (parseFloat(a.interest_rate) || 0);
    }
    return (parseFloat(a.balance) || 0) - (parseFloat(b.balance) || 0);
  });

  const balances = sortedDebts.map((d) => parseFloat(d.balance) || 0);
  const rates = sortedDebts.map((d) => (parseFloat(d.interest_rate) || 0) / 100 / 12);
  const minPayments = sortedDebts.map((d) => parseFloat(d.minimum_payment) || 0);
  const totalMin = minPayments.reduce((s, p) => s + p, 0);
  const effectiveBudget = Math.max(monthlyBudget, totalMin);

  let month = 0;
  let totalInterest = 0;
  const projections: { month: number; total: number }[] = [
    { month: 0, total: Math.round(balances.reduce((a, b) => a + b, 0)) },
  ];
  const milestones: { month: number; celebration: string }[] = [];

  while (balances.some((b) => b > 0.01) && month < 360) {
    month++;
    // 1. Accrue interest
    for (let i = 0; i < balances.length; i++) {
      if (balances[i] <= 0) continue;
      const interest = balances[i] * rates[i];
      totalInterest += interest;
      balances[i] += interest;
    }

    // 2. Pay minimums on all active debts first
    let remainingBudget = effectiveBudget;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i] <= 0) continue;
      const pay = Math.min(minPayments[i], balances[i], remainingBudget);
      balances[i] -= pay;
      remainingBudget -= pay;
      if (balances[i] <= 0.01) {
        balances[i] = 0;
        milestones.push({ month, celebration: `${sortedDebts[i].name} paid off!` });
      }
    }

    // 3. Roll over all extra/freed budget into the top-priority active debt(s)
    for (let i = 0; i < balances.length && remainingBudget > 0.01; i++) {
      if (balances[i] <= 0) continue;
      const extraPay = Math.min(balances[i], remainingBudget);
      balances[i] -= extraPay;
      remainingBudget -= extraPay;
      if (balances[i] <= 0.01) {
        balances[i] = 0;
        milestones.push({ month, celebration: `${sortedDebts[i].name} paid off!` });
      }
    }

    if (month % 3 === 0 || balances.every((b) => b <= 0)) {
      projections.push({ month, total: Math.round(balances.reduce((a, b) => a + b, 0)) });
    }
  }

  const payoffDate = new Date();
  payoffDate.setMonth(payoffDate.getMonth() + month);

  return {
    strategy,
    months_to_payoff: month,
    total_interest: Math.round(totalInterest),
    payoff_date: payoffDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long' }),
    order: sortedDebts,
    milestones,
    projections,
  };
};

const DebtPayoffPlanner: React.FC = () => {
  const { debts, creditCards, addDebt: addDebtToStore, updateDebt: updateDebtInStore, removeDebt: removeDebtFromStore, preferences } = useFinance();
  const currency = preferences.currency;
  const [includeCreditCards, setIncludeCreditCards] = useState(true);

  const [monthlyBudget, setMonthlyBudget] = useState('1200');
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');
  const [result, setResult] = useState<any>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);

  const [newDebt, setNewDebt] = useState<Debt>({
    id: '', name: '', balance: '', interest_rate: '', minimum_payment: ''
  });

  const combinedDebts: (Debt & { isCard?: boolean })[] = [
    ...debts,
    ...(includeCreditCards
      ? creditCards
          .filter((cc) => (parseFloat(cc.balance) || 0) > 0)
          .map((cc) => ({
            id: `cc-${cc.id}`,
            name: cc.card_name,
            balance: cc.balance,
            interest_rate: cc.apr,
            minimum_payment: String(Math.round(Math.max(25, (parseFloat(cc.balance) || 0) * 0.03))),
            isCard: true,
          }))
      : []),
  ];

  const calculatePayoff = () => {
    if (combinedDebts.length === 0) return;
    const budget = parseFloat(monthlyBudget) || 0;
    const primary = simulatePayoff(combinedDebts, budget, strategy);
    const otherStrategy = strategy === 'avalanche' ? 'snowball' : 'avalanche';
    const comparison = simulatePayoff(combinedDebts, budget, otherStrategy);
    setResult({
      ...primary,
      comparisonInterestDiff: comparison.total_interest - primary.total_interest,
      comparisonMonthsDiff: comparison.months_to_payoff - primary.months_to_payoff,
      otherStrategy,
    });
  };

  const openAddDebt = () => {
    setEditingDebtId(null);
    setNewDebt({ id: '', name: '', balance: '', interest_rate: '', minimum_payment: '' });
    setShowAddModal(true);
  };

  const openEditDebt = (debt: Debt) => {
    setEditingDebtId(debt.id);
    setNewDebt({ ...debt });
    setShowAddModal(true);
  };

  const addDebt = async () => {
    if (newDebt.name && newDebt.balance) {
      try {
        const payload = {
          name: newDebt.name,
          balance: newDebt.balance,
          interest_rate: newDebt.interest_rate || '0',
          minimum_payment: newDebt.minimum_payment || '50',
        };
        if (editingDebtId) {
          await updateDebtInStore(editingDebtId, payload);
        } else {
          await addDebtToStore(payload);
        }
        setEditingDebtId(null);
        setNewDebt({ id: '', name: '', balance: '', interest_rate: '', minimum_payment: '' });
        setShowAddModal(false);
      } catch (error) {
        console.error("Error saving debt: ", error);
        alert("Failed to save debt.");
      }
    }
  };

  const removeDebt = async (id: string) => {
    if (!confirm('Are you sure you want to delete this debt?')) return;
    try {
      await removeDebtFromStore(id);
    } catch (error) {
      console.error("Error removing debt: ", error);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Debt Payoff Planner"
        subtitle="Compare Avalanche vs. Snowball strategies with rollover math"
        icon={Target}
        accent="indigo"
        actions={
          <button
            onClick={openAddDebt}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Debt
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title="Your Debts"
          subtitle="Loans and optional active credit cards"
          headerAction={
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCreditCards}
                onChange={(e) => setIncludeCreditCards(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              Include Credit Cards
            </label>
          }
        >
          <div className="space-y-3">
            {combinedDebts.map((debt, index) => (
              <div key={debt.id} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 relative group">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <h4 className="font-semibold text-slate-900 dark:text-white">{debt.name}</h4>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${debt.isCard ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'}`}>
                      {debt.isCard ? 'Card' : 'Loan'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 px-2 py-0.5 rounded-full">#{index + 1}</span>
                    {!debt.isCard && (
                      <>
                        <button onClick={() => openEditDebt(debt)} className="p-1 text-slate-400 hover:text-blue-600 rounded-lg" title="Edit debt"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => removeDebt(debt.id)} className="p-1 text-slate-400 hover:text-red-600 rounded-lg" title="Delete debt"><X className="w-4 h-4" /></button>
                      </>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm tabular-nums">
                  <div><p className="text-xs text-slate-500 dark:text-slate-400">Balance</p><p className="font-semibold text-slate-900 dark:text-white">{formatMoney(parseFloat(debt.balance) || 0, currency)}</p></div>
                  <div><p className="text-xs text-slate-500 dark:text-slate-400">APR</p><p className="font-semibold text-slate-900 dark:text-white">{debt.interest_rate}%</p></div>
                  <div><p className="text-xs text-slate-500 dark:text-slate-400">Min Payment</p><p className="font-semibold text-slate-900 dark:text-white">{formatMoney(parseFloat(debt.minimum_payment) || 0, currency)}</p></div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <h4 className="font-medium text-gray-700 mb-3">Payoff Strategy</h4>
            <div className="flex flex-col sm:flex-row gap-4">
              <button onClick={() => setStrategy('avalanche')} className={`p-4 rounded-lg border-2 transition-colors flex-1 ${strategy === 'avalanche' ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                <div className="flex items-center gap-2 mb-2"><TrendingUp className="w-5 h-5 text-blue-600" /><span className="font-semibold">Avalanche</span></div>
                <p className="text-xs text-gray-500">Highest APR first</p>
              </button>
              <button onClick={() => setStrategy('snowball')} className={`p-4 rounded-lg border-2 transition-colors flex-1 ${strategy === 'snowball' ? 'border-purple-500 bg-purple-50' : 'border-gray-200'}`}>
                <div className="flex items-center gap-2 mb-2"><Target className="w-5 h-5 text-purple-600" /><span className="font-semibold">Snowball</span></div>
                <p className="text-xs text-gray-500">Smallest balance first</p>
              </button>
            </div>
          </div>

          <div className="mt-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">Monthly Debt Budget</label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input type="number" value={monthlyBudget} onChange={e => setMonthlyBudget(e.target.value)} className="w-full pl-9 pr-4 py-3 border border-gray-300 rounded-lg text-lg" />
            </div>
          </div>

          <button onClick={calculatePayoff} className="mt-4 w-full py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 flex items-center justify-center gap-2">
            <Calendar className="w-5 h-5" />Calculate Payoff Plan
          </button>
        </Card>

        <div className="space-y-4">
          {result ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Card className="bg-gradient-to-br from-blue-50 to-blue-100">
                  <div className="text-center">
                    <p className="text-sm text-blue-600 font-medium">Debt-Free Date</p>
                    <p className="text-xl font-bold text-blue-900 mt-1">{result.payoff_date}</p>
                    <p className="text-xs text-blue-600 mt-1">{result.months_to_payoff} months</p>
                  </div>
                </Card>
                <Card className="bg-gradient-to-br from-red-50 to-red-100">
                  <div className="text-center">
                    <p className="text-sm text-red-600 font-medium">Total Interest</p>
                    <p className="text-xl font-bold text-red-900 mt-1">${result.total_interest.toLocaleString()}</p>
                    {result.comparisonInterestDiff !== 0 && (
                      <p className={`text-xs mt-1 font-medium ${result.comparisonInterestDiff > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {result.comparisonInterestDiff > 0
                          ? `Saves $${result.comparisonInterestDiff.toLocaleString()} vs ${result.otherStrategy}`
                          : `Costs $${Math.abs(result.comparisonInterestDiff).toLocaleString()} more vs ${result.otherStrategy}`}
                      </p>
                    )}
                  </div>
                </Card>
              </div>

              <Card title="Payoff Projection">
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.projections}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="month" stroke="#6B7280" fontSize={10} />
                      <YAxis stroke="#6B7280" fontSize={10} tickFormatter={(v) => `$${v/1000}k`} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="total" stroke="#3B82F6" fill="#3B82F620" strokeWidth={2} name="Remaining Debt" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card title="Payoff Order" subtitle={`Based on ${result.strategy} method`}>
                <div className="space-y-3">
                  {result.order.map((debt: any, index: number) => (
                    <div key={debt.id} className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                      <div className="w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">{index + 1}</div>
                      <div className="flex-1">
                        <h4 className="font-medium">{debt.name}</h4>
                        <p className="text-sm text-gray-500">${parseFloat(debt.balance).toLocaleString()}</p>
                      </div>
                      <span className="text-sm font-medium text-blue-600">{debt.interest_rate}% APR</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card title="Milestones" subtitle="Celebrate your progress">
                <div className="space-y-2">
                  {result.milestones.map((milestone: any, index: number) => (
                    <div key={index} className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
                      <Trophy className="w-5 h-5 text-yellow-500" />
                      <div>
                        <span className="text-sm font-bold text-green-800">Month {milestone.month}</span>
                        <p className="text-green-700 font-medium">{milestone.celebration}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          ) : (
            <Card className="h-96 flex items-center justify-center">
              <div className="text-center text-gray-400"><Target className="w-12 h-12 mx-auto mb-4" /><p>Add your debts and calculate your payoff plan</p></div>
            </Card>
          )}
        </div>
      </div>

      <Modal
        isOpen={showAddModal}
        onClose={() => { setShowAddModal(false); setEditingDebtId(null); }}
        title={editingDebtId ? 'Edit Debt' : 'Add New Debt'}
        subtitle="Include loans or credit lines in your payoff simulation"
        footer={
          <>
            <button onClick={() => { setShowAddModal(false); setEditingDebtId(null); }} className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
            <button onClick={addDebt} className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700">{editingDebtId ? 'Save Changes' : 'Add Debt'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Debt Name</label><input type="text" value={newDebt.name} onChange={e => setNewDebt({ ...newDebt, name: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" placeholder="e.g., Student Loan" /></div>
          <div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Balance</label><input type="number" value={newDebt.balance} onChange={e => setNewDebt({ ...newDebt, balance: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">APR %</label><input type="number" step="0.01" value={newDebt.interest_rate} onChange={e => setNewDebt({ ...newDebt, interest_rate: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" /></div>
            <div><label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Min Payment</label><input type="number" value={newDebt.minimum_payment} onChange={e => setNewDebt({ ...newDebt, minimum_payment: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" /></div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default DebtPayoffPlanner;