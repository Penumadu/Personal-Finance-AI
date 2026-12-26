import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { DollarSign, Plus, Trash2, Pencil } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, IncomeItem } from '../context/FinanceContext';
import { formatMoney } from '../lib/financeMath';

type IncomeSource = IncomeItem;

const typeColors: Record<string, string> = {
  salary: '#3B82F6',
  freelance: '#8B5CF6',
  investment: '#10B981',
  rental: '#F59E0B',
  benefits: '#06B6D4',
  other: '#6B7280'
};

const frequencyMultipliers: Record<string, number> = {
  weekly: 4.33,
  biweekly: 2.17,
  monthly: 1,
  quarterly: 0.33,
  yearly: 0.0833
};

const IncomeTracker: React.FC = () => {
  const { income: sources, addIncome, updateIncome, removeIncome, preferences, updatePreferences } = useFinance();
  const currency = preferences.currency;
  const effectiveTaxRate = preferences.effectiveTaxRate;

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newSource, setNewSource] = useState<IncomeSource>({
    id: '',
    source_type: 'salary',
    source_name: '',
    amount: '',
    frequency: 'monthly',
    earner: 'Primary Earner',
  });

  const calculateMonthlyIncome = () => {
    return sources.reduce((sum, source) => {
      const multiplier = frequencyMultipliers[source.frequency] || 1;
      return sum + parseFloat(source.amount || '0') * multiplier;
    }, 0);
  };

  const getSourceBreakdown = () => {
    return sources.map(source => {
      const multiplier = frequencyMultipliers[source.frequency] || 1;
      const monthlyAmount = parseFloat(source.amount || '0') * multiplier;
      return {
        name: source.source_name,
        value: monthlyAmount,
        color: typeColors[source.source_type] || '#6B7280'
      };
    });
  };

  const getMonthlyTrend = () => {
    const monthly = calculateMonthlyIncome();
    return [
      { month: 'Jan', income: monthly * 0.95 },
      { month: 'Feb', income: monthly * 0.98 },
      { month: 'Mar', income: monthly * 1.02 },
      { month: 'Apr', income: monthly },
      { month: 'May', income: monthly * 1.05 },
      { month: 'Jun', income: monthly * 1.03 }
    ];
  };

  const openAddModal = () => {
    setEditingId(null);
    setNewSource({ id: '', source_type: 'salary', source_name: '', amount: '', frequency: 'monthly', earner: 'Primary Earner' });
    setShowAddModal(true);
  };

  const openEditModal = (source: IncomeSource) => {
    setEditingId(source.id);
    setNewSource({ ...source });
    setShowAddModal(true);
  };

  const addSource = async () => {
    if (newSource.source_name && newSource.amount) {
      try {
        const { id: _id, ...sourceData } = newSource;
        if (editingId) {
          await updateIncome(editingId, sourceData);
        } else {
          await addIncome(sourceData);
        }
        setEditingId(null);
        setNewSource({ id: '', source_type: 'salary', source_name: '', amount: '', frequency: 'monthly' });
        setShowAddModal(false);
      } catch (error) {
        console.error("Error saving income source: ", error);
        alert("Failed to save income source.");
      }
    }
  };

  const removeSource = async (id: string) => {
    if (!confirm('Are you sure you want to delete this income source?')) return;
    try {
      await removeIncome(id);
    } catch (error) {
      console.error("Error removing income source: ", error);
    }
  };

  const totalMonthly = calculateMonthlyIncome();
  const totalAnnual = totalMonthly * 12;
  const breakdown = getSourceBreakdown();
  const trend = getMonthlyTrend();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income Tracker"
        subtitle="Manage income streams and estimate after-tax take-home pay"
        icon={DollarSign}
        accent="blue"
        actions={
          <button
            onClick={openAddModal}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Income
          </button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Gross</p>
          <p className="text-lg sm:text-2xl font-heading font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">{formatMoney(totalMonthly, currency)}</p>
        </Card>
        <Card>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Annual Gross</p>
          <p className="text-lg sm:text-2xl font-heading font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-1">{formatMoney(totalAnnual, currency)}</p>
        </Card>
        <Card>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Income Sources</p>
          <p className="text-lg sm:text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">{sources.length}</p>
        </Card>
        <Card>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Est. Net Monthly</p>
          <p className="text-lg sm:text-2xl font-heading font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">{formatMoney(totalMonthly * (1 - effectiveTaxRate / 100), currency)}</p>
        </Card>
      </div>

      {/* After-Tax Take-Home Pay Estimator */}
      <Card title="After-Tax Take-Home Pay Estimator" subtitle="Saved to household profile — drives Deficit/Surplus calculations site-wide">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">Effective Tax Rate</span>
              <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">{effectiveTaxRate}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={effectiveTaxRate}
              onChange={(e) => updatePreferences({ effectiveTaxRate: Number(e.target.value) })}
              className="w-full accent-blue-600"
            />
            <label className="mt-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.useNetIncome}
                onChange={(e) => updatePreferences({ useNetIncome: e.target.checked })}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              <span>Use Net (After-Tax) income for cash flow &amp; deficit</span>
            </label>
          </div>
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 rounded-xl text-center">
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium uppercase">Est. Net Monthly</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-900 dark:text-emerald-200 mt-1">
              {formatMoney(totalMonthly * (1 - effectiveTaxRate / 100), currency)}
            </p>
          </div>
          <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 rounded-xl text-center">
            <p className="text-xs text-blue-700 dark:text-blue-400 font-medium uppercase">Est. Net Annual</p>
            <p className="text-2xl font-bold tabular-nums text-blue-900 dark:text-blue-200 mt-1">
              {formatMoney(totalAnnual * (1 - effectiveTaxRate / 100), currency)}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Income Trend Chart */}
        <Card title="Income Trend" subtitle="Last 6 months projection">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="month" stroke="#6B7280" fontSize={12} />
                <YAxis stroke="#6B7280" fontSize={12} tickFormatter={(v) => `$${v/1000}k`} />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="income" stroke="#10B981" strokeWidth={3} dot={{ fill: '#10B981', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Income Breakdown Pie */}
        <Card title="Income Breakdown by Source">
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={breakdown} cx="50%" cy="50%" innerRadius={40} outerRadius={70} paddingAngle={2} dataKey="value">
                  {breakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            {breakdown.map((item, index) => (
              <div key={index} className="flex items-center gap-2 text-sm">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-gray-600">{item.name}</span>
                <span className="font-medium ml-auto">${item.value.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Income Sources List */}
      <Card title="Your Income Sources">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sources.map((source) => {
            const monthlyAmount = parseFloat(source.amount) * (frequencyMultipliers[source.frequency] || 1);
            return (
              <div key={source.id} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 relative group">
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => openEditModal(source)}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors"
                    title="Edit income source"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => removeSource(source.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                    title="Delete income source"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${typeColors[source.source_type]}20` }}>
                      <div className="w-4 h-4 rounded-full" style={{ backgroundColor: typeColors[source.source_type] }} />
                    </div>
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-white">{source.source_name}</h4>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 capitalize px-2 py-0.5 bg-slate-200/80 dark:bg-slate-700 rounded-full">
                          {source.source_type}
                        </span>
                        {source.earner && (
                          <span className="text-[11px] text-blue-700 dark:text-blue-300 px-2 py-0.5 bg-blue-100/80 dark:bg-blue-950/60 rounded-full">
                            {source.earner}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <div className="text-sm text-slate-500 dark:text-slate-400">
                    {source.frequency.charAt(0).toUpperCase() + source.frequency.slice(1)}
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{formatMoney(parseFloat(source.amount) || 0, currency)}</p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">{formatMoney(monthlyAmount, currency)}/month</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Add/Edit Income Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => { setShowAddModal(false); setEditingId(null); }}
        title={editingId ? 'Edit Income Source' : 'Add Income Source'}
        subtitle="Track salary, freelance, rental, or investment income"
        footer={
          <>
            <button onClick={() => { setShowAddModal(false); setEditingId(null); }} className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
            <button onClick={addSource} className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700">{editingId ? 'Save Changes' : 'Add Income Source'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Source Name</label>
            <input type="text" value={newSource.source_name} onChange={e => setNewSource({ ...newSource, source_name: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" placeholder="e.g., Acme Corp Salary" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Source Type</label>
              <select value={newSource.source_type} onChange={e => setNewSource({ ...newSource, source_type: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
                <option value="salary">Salary</option>
                <option value="freelance">Freelance</option>
                <option value="investment">Investment</option>
                <option value="rental">Rental</option>
                <option value="benefits">Benefits</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Family Member</label>
              <select value={newSource.earner || 'Primary Earner'} onChange={e => setNewSource({ ...newSource, earner: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
                <option value="Primary Earner">Primary Earner</option>
                <option value="Partner">Partner</option>
                <option value="Household">Household</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Amount</label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type="number" value={newSource.amount} onChange={e => setNewSource({ ...newSource, amount: e.target.value })} className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Frequency</label>
              <select value={newSource.frequency} onChange={e => setNewSource({ ...newSource, frequency: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
                <option value="weekly">Weekly</option>
                <option value="biweekly">Bi-weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default IncomeTracker;