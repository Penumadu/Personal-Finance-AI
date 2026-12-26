import React, { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, AreaChart, Area } from 'recharts';
import { TrendingUp, DollarSign, Plus, Trash2, Building2, Briefcase, Wallet, PiggyBank, Target, PieChart as PieChartIcon, ArrowUpRight, ArrowDownRight, Shield, Calendar, Pencil } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, InvestmentItem } from '../context/FinanceContext';
import { formatMoney } from '../lib/financeMath';

type Investment = InvestmentItem;

const InvestmentsTracker: React.FC = () => {
  const { investments, addInvestment, updateInvestment, removeInvestment, preferences } = useFinance();
  const currency = preferences.currency;

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newInvestment, setNewInvestment] = useState<Partial<Investment>>({
    name: '',
    type: 'tfsa',
    value: '',
    return_rate: '',
    ytd_return: '',
    provider: '',
    risk_level: 'medium',
    last_updated: new Date().toISOString().split('T')[0]
  });
  const [activeTab, setActiveTab] = useState<'overview' | 'breakdown' | 'performance' | 'projection'>('overview');
  const [monthlyContribution, setMonthlyContribution] = useState(1000);
  const [horizonYears, setHorizonYears] = useState(20);

  const getTypeColor = (type: string) => {
    const colors: Record<string, string> = {
      tfsa: '#10B981',
      rrsp: '#3B82F6',
      non_registered: '#8B5CF6',
      resp: '#F59E0B',
      corp: '#EC4899',
      rental: '#06B6D4',
      stocks: '#EF4444',
      bonds: '#6366F1',
      gics: '#14B8A6',
      savings: '#22C55E'
    };
    return colors[type] || '#6B7280';
  };

  const getTypeIcon = (type: string) => {
    const icons: Record<string, any> = {
      tfsa: PiggyBank,
      rrsp: Wallet,
      non_registered: Briefcase,
      resp: Target,
      corp: Building2,
      rental: Building2,
      stocks: TrendingUp,
      bonds: Shield,
      gics: Calendar,
      savings: DollarSign
    };
    return icons[type] || DollarSign;
  };

  const getTypeName = (type: string) => {
    const names: Record<string, string> = {
      tfsa: 'TFSA',
      rrsp: 'RRSP',
      non_registered: 'Non-Registered',
      resp: 'RESP',
      corp: 'Corporate',
      rental: 'Rental Property',
      stocks: 'Stocks',
      bonds: 'Bonds',
      gics: 'GICs',
      savings: 'Savings'
    };
    return names[type] || type;
  };

  const totalValue = investments.reduce((sum, inv) => sum + (parseFloat(inv.value) || 0), 0);
  const weightedReturn = totalValue > 0
    ? investments.reduce((sum, inv) => sum + (parseFloat(inv.return_rate) || 0) * (parseFloat(inv.value) || 0), 0) / totalValue
    : 0;
  const totalYTD = investments.reduce((sum, inv) => sum + ((parseFloat(inv.value) || 0) * (parseFloat(inv.ytd_return) || 0) / 100), 0);

  const getAllocationData = () => {
    const grouped = investments.reduce((acc, inv) => {
      const type = getTypeName(inv.type);
      if (!acc[type]) {
        acc[type] = { name: type, value: 0, color: getTypeColor(inv.type) };
      }
      acc[type].value += parseFloat(inv.value) || 0;
      return acc;
    }, {} as Record<string, { name: string; value: number; color: string }>);
    
    return Object.values(grouped);
  };

  const getPerformanceData = () => {
    return [...investments]
      .sort((a, b) => parseFloat(b.ytd_return) - parseFloat(a.ytd_return))
      .slice(0, 8)
      .map(inv => ({
        name: inv.name.length > 20 ? inv.name.substring(0, 20) + '...' : inv.name,
        return: parseFloat(inv.ytd_return) || 0,
        value: parseFloat(inv.value) || 0,
        color: getTypeColor(inv.type)
      }));
  };

  const getRiskBreakdown = () => {
    const low = investments.filter(i => i.risk_level === 'low').reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    const medium = investments.filter(i => i.risk_level === 'medium').reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    const high = investments.filter(i => i.risk_level === 'high').reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    return [
      { name: 'Low Risk', value: low, color: '#10B981' },
      { name: 'Medium Risk', value: medium, color: '#F59E0B' },
      { name: 'High Risk', value: high, color: '#EF4444' }
    ].filter(r => r.value > 0);
  };

  const openAddModal = () => {
    setEditingId(null);
    setNewInvestment({
      name: '', type: 'tfsa', value: '', return_rate: '', ytd_return: '',
      provider: '', risk_level: 'medium', last_updated: new Date().toISOString().split('T')[0]
    });
    setShowAddModal(true);
  };

  const openEditModal = (inv: Investment) => {
    setEditingId(inv.id);
    setNewInvestment({ ...inv });
    setShowAddModal(true);
  };

  const handleAddInvestment = async () => {
    if (!newInvestment.name || !newInvestment.value) return;
    try {
      const payload = {
        name: newInvestment.name,
        type: (newInvestment.type || 'tfsa') as Investment['type'],
        value: newInvestment.value || '0',
        return_rate: newInvestment.return_rate || '0',
        ytd_return: newInvestment.ytd_return || '0',
        provider: newInvestment.provider || 'Self-Directed',
        risk_level: (newInvestment.risk_level || 'medium') as Investment['risk_level'],
        last_updated: new Date().toISOString().split('T')[0],
      };
      if (editingId) {
        await updateInvestment(editingId, payload);
      } else {
        await addInvestment(payload);
      }
      setEditingId(null);
      setShowAddModal(false);
      setNewInvestment({
        name: '', type: 'tfsa', value: '', return_rate: '', ytd_return: '',
        provider: '', risk_level: 'medium', last_updated: new Date().toISOString().split('T')[0]
      });
    } catch (error) {
      console.error("Error saving investment: ", error);
      alert("Failed to save investment.");
    }
  };

  const deleteInvestment = async (id: string) => {
    if (!confirm('Are you sure you want to delete this investment?')) return;
    try {
      await removeInvestment(id);
    } catch (error) {
      console.error("Error removing investment: ", error);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investments Tracker"
        subtitle="Canadian portfolio allocation, performance & growth projections"
        icon={PieChartIcon}
        accent="emerald"
        actions={
          <button
            onClick={openAddModal}
            className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 text-white text-sm rounded-xl font-semibold hover:bg-emerald-700 transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Investment
          </button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Total Portfolio', value: formatMoney(totalValue, currency), color: 'text-slate-900 dark:text-white' },
          { label: 'Weighted Return', value: `${weightedReturn.toFixed(2)}%`, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'YTD Gains', value: formatMoney(totalYTD, currency), color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Accounts', value: `${investments.length}`, color: 'text-slate-900 dark:text-white' },
        ].map((stat) => (
          <Card key={stat.label}>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{stat.label}</p>
            <p className={`text-lg sm:text-2xl font-heading font-bold mt-1 ${stat.color}`}>{stat.value}</p>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'breakdown', label: 'Breakdown' },
          { id: 'performance', label: 'Performance' },
          { id: 'projection', label: 'Growth Projection' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Investment List */}
          <Card title="Your Investments">
            <div className="space-y-3">
              {investments.map((inv) => {
                const Icon = getTypeIcon(inv.type);
                const isPositive = parseFloat(inv.ytd_return) >= 0;
                return (
                  <div key={inv.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors group">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: getTypeColor(inv.type) + '20' }}>
                        <Icon className="w-5 h-5" style={{ color: getTypeColor(inv.type) }} />
                      </div>
                      <div>
                        <h4 className="font-semibold text-gray-900">{inv.name}</h4>
                        <p className="text-xs text-gray-500">{inv.provider} • {getTypeName(inv.type)}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-gray-900">${parseFloat(inv.value).toLocaleString()}</p>
                      <p className={`text-xs flex items-center justify-end gap-1 ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
                        {isPositive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {inv.ytd_return}% YTD
                      </p>
                    </div>
                    <div className="flex items-center gap-1 ml-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button onClick={() => openEditModal(inv)} className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg" title="Edit investment">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => deleteInvestment(inv.id)} className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg" title="Delete investment">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Canadian Account Summary */}
          <Card title="Canadian Account Summary">
            <div className="space-y-4">
              {['tfsa', 'rrsp', 'resp', 'corp', 'non_registered', 'rental'].map(type => {
                const accounts = investments.filter(i => i.type === type);
                if (accounts.length === 0) return null;
                const total = accounts.reduce((sum, i) => sum + parseFloat(i.value), 0);
                const Icon = getTypeIcon(type);
                return (
                  <div key={type} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: getTypeColor(type) + '20' }}>
                        <Icon className="w-4 h-4" style={{ color: getTypeColor(type) }} />
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{getTypeName(type)}</p>
                        <p className="text-xs text-gray-500">{accounts.length} account{accounts.length > 1 ? 's' : ''}</p>
                      </div>
                    </div>
                    <p className="font-semibold text-gray-900">${total.toLocaleString()}</p>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'breakdown' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Asset Allocation Pie Chart */}
          <Card title="Asset Allocation">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={getAllocationData()}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {getAllocationData().map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Risk Distribution */}
          <Card title="Risk Distribution">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={getRiskBreakdown()}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {getRiskBreakdown().map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 flex justify-center gap-6">
              {getRiskBreakdown().map((item) => (
                <div key={item.name} className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-sm text-gray-600">{item.name}: ${item.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Performance Chart */}
          <Card title="YTD Performance by Investment">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getPerformanceData()} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" tickFormatter={(v) => `${v}%`} />
                  <YAxis type="category" dataKey="name" width={120} fontSize={10} />
                  <Tooltip formatter={(value) => `${Number(value).toFixed(2)}%`} />
                  <Bar dataKey="return" radius={[0, 4, 4, 0]}>
                    {getPerformanceData().map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Top Performers */}
          <Card title="Top Performers">
            <div className="space-y-3">
              {[...investments]
                .sort((a, b) => parseFloat(b.ytd_return) - parseFloat(a.ytd_return))
                .slice(0, 5)
                .map((inv, idx) => {
                  return (
                    <div key={inv.id} className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-green-600 text-white text-xs flex items-center justify-center font-bold">
                          {idx + 1}
                        </span>
                        <div>
                          <p className="font-medium text-gray-900">{inv.name}</p>
                          <p className="text-xs text-gray-500">{inv.provider}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-green-600">+{inv.ytd_return}%</p>
                        <p className="text-xs text-gray-500">${(parseFloat(inv.value) * parseFloat(inv.ytd_return) / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                      </div>
                    </div>
                  );
                })}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'projection' && (() => {
        const rate = (weightedReturn || 7) / 100;
        const projData = [];
        let balance = totalValue;
        let contributed = totalValue;
        for (let yr = 0; yr <= horizonYears; yr++) {
          projData.push({
            year: `Yr ${yr}`,
            total: Math.round(balance),
            contributed: Math.round(contributed),
          });
          for (let m = 0; m < 12; m++) {
            balance = balance * (1 + rate / 12) + monthlyContribution;
            contributed += monthlyContribution;
          }
        }
        const finalBalance = projData[projData.length - 1]?.total || 0;
        const totalContrib = projData[projData.length - 1]?.contributed || 0;
        const totalGrowth = Math.max(0, finalBalance - totalContrib);

        return (
          <div className="space-y-6">
            <Card title="Compound Growth & Retirement Projection" subtitle={`Projected at your portfolio's weighted return (${(weightedReturn || 7).toFixed(2)}%/yr)`}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-gray-700">Monthly Contribution</span>
                    <span className="font-bold text-green-600">${monthlyContribution.toLocaleString()}/mo</span>
                  </div>
                  <input type="range" min={0} max={5000} step={100} value={monthlyContribution} onChange={(e) => setMonthlyContribution(Number(e.target.value))} className="w-full accent-green-600" />
                </div>
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-gray-700">Time Horizon</span>
                    <span className="font-bold text-blue-600">{horizonYears} years</span>
                  </div>
                  <input type="range" min={5} max={35} step={1} value={horizonYears} onChange={(e) => setHorizonYears(Number(e.target.value))} className="w-full accent-blue-600" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="p-4 bg-green-50 rounded-xl text-center">
                  <p className="text-xs text-green-600 font-medium uppercase">Projected Value ({horizonYears}Y)</p>
                  <p className="text-2xl font-bold text-green-900 mt-1">${finalBalance.toLocaleString()}</p>
                </div>
                <div className="p-4 bg-blue-50 rounded-xl text-center">
                  <p className="text-xs text-blue-600 font-medium uppercase">Total Contributed</p>
                  <p className="text-2xl font-bold text-blue-900 mt-1">${totalContrib.toLocaleString()}</p>
                </div>
                <div className="p-4 bg-purple-50 rounded-xl text-center">
                  <p className="text-xs text-purple-600 font-medium uppercase">Compound Growth</p>
                  <p className="text-2xl font-bold text-purple-900 mt-1">${totalGrowth.toLocaleString()}</p>
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={projData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="year" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                    <Tooltip content={<ChartTooltip />} />
                    <Area type="monotone" dataKey="total" stroke="#10B981" fill="#10B98130" strokeWidth={2} name="Projected Portfolio" />
                    <Area type="monotone" dataKey="contributed" stroke="#3B82F6" fill="#3B82F620" strokeWidth={2} name="Principal Contributed" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        );
      })()}

      {/* Canadian Investment Tips */}
      <Card title="Canadian Investment Insights" subtitle="Tax-advantaged planning tips">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">TFSA vs RRSP</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">TFSA is better if you're in a lower tax bracket. RRSP benefits more in higher brackets with larger deductions.</p>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">Contribution Room</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">2026 TFSA limit is $7,000. RRSP is 18% of previous year's earned income, up to $32,490.</p>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <Building2 className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">Diversification</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Consider holding US stocks in RRSP to avoid 15% withholding tax on dividends paid to US companies.</p>
          </div>
        </div>
      </Card>

      {/* Add/Edit Investment Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => { setShowAddModal(false); setEditingId(null); }}
        title={editingId ? 'Edit Investment' : 'Add New Investment'}
        subtitle="Track TFSA, RRSP, stocks, or savings accounts"
        maxWidth="lg"
        footer={
          <>
            <button onClick={() => { setShowAddModal(false); setEditingId(null); }} className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
            <button onClick={handleAddInvestment} className="px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700">{editingId ? 'Save Changes' : 'Add Investment'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Investment Name</label>
            <input type="text" value={newInvestment.name} onChange={(e) => setNewInvestment({...newInvestment, name: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" placeholder="e.g., TFSA High Interest Savings" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Account Type</label>
              <select value={newInvestment.type} onChange={(e) => setNewInvestment({...newInvestment, type: e.target.value as any})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
                <option value="tfsa">TFSA</option>
                <option value="rrsp">RRSP</option>
                <option value="resp">RESP</option>
                <option value="corp">Corporate</option>
                <option value="non_registered">Non-Registered</option>
                <option value="rental">Rental Property</option>
                <option value="stocks">Stocks</option>
                <option value="bonds">Bonds</option>
                <option value="gics">GICs</option>
                <option value="savings">Savings</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Risk Level</label>
              <select value={newInvestment.risk_level} onChange={(e) => setNewInvestment({...newInvestment, risk_level: e.target.value as any})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Current Value ($)</label>
              <input type="number" value={newInvestment.value} onChange={(e) => setNewInvestment({...newInvestment, value: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Return Rate (%)</label>
              <input type="number" step="0.01" value={newInvestment.return_rate} onChange={(e) => setNewInvestment({...newInvestment, return_rate: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">YTD Return (%)</label>
              <input type="number" step="0.01" value={newInvestment.ytd_return} onChange={(e) => setNewInvestment({...newInvestment, ytd_return: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Provider</label>
              <input type="text" value={newInvestment.provider} onChange={(e) => setNewInvestment({...newInvestment, provider: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" placeholder="e.g., Questrade" />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default InvestmentsTracker;
