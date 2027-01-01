import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { DollarSign, Plus, Trash2, Pencil, Percent, Users, Briefcase, GripVertical, RotateCcw } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader } from './ui/PageHeader';
import {
  BentoKpiStrip,
  BentoFunnelCard,
  BentoChannelBarsCard,
} from './ui/BentoPrimitives';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useAuth } from '../context/AuthContext';
import { useFinance, IncomeItem } from '../context/FinanceContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCardOrder } from '../lib/useCardOrder';
import {
  formatMoney,
  getIncomeItemTaxBreakdown,
  getHouseholdIncomeTotals,
  getEarnerIncomeBreakdown,
} from '../lib/financeMath';

type IncomeSource = IncomeItem;

const typeColors: Record<string, string> = {
  salary: '#2563EB',
  freelance: '#7C3AED',
  investment: '#059669',
  rental: '#D97706',
  benefits: '#0891B2',
  other: '#64748B',
};

const IncomeTracker: React.FC = () => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const {
    income: sources,
    addIncome,
    updateIncome,
    removeIncome,
    preferences,
    updatePreferences,
  } = useFinance();
  const currency = preferences.currency;
  const effectiveTaxRate = preferences.effectiveTaxRate;

  const {
    orderedItems: orderedSources,
    isCustomOrder: isIncomeOrderCustom,
    resetOrder: resetIncomeOrder,
    getDragProps: getIncomeDragProps,
    getDragClassName: getIncomeDragClassName,
  } = useCardOrder('income_sources', sources, (s) => s.id, user?.uid);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newSource, setNewSource] = useState<IncomeSource>({
    id: '',
    source_type: 'salary',
    source_name: '',
    amount: '',
    frequency: 'monthly',
    earner: 'Primary Earner',
    taxType: 'after_tax',
    taxRate: '0',
  });

  const totals = getHouseholdIncomeTotals(sources, effectiveTaxRate, preferences.useNetIncome);
  const totalNetMonthly = totals.netMonthlyIncome;
  const totalGrossMonthly = totals.grossMonthlyIncome;
  const totalTaxMonthly = totals.estimatedMonthlyTax;
  const totalNetAnnual = totalNetMonthly * 12;

  const breakdown = sources.map((source) => {
    const b = getIncomeItemTaxBreakdown(source, effectiveTaxRate, preferences.useNetIncome);
    return {
      name: source.source_name,
      value: Math.round(b.netMonthly),
      color: typeColors[source.source_type] || '#64748B',
    };
  });

  const earnerBreakdown = getEarnerIncomeBreakdown(sources, effectiveTaxRate);
  const earnerChartData = earnerBreakdown.map((e) => ({
    earner: e.earner,
    takeHome: Math.round(e.netMonthly),
    tax: Math.round(e.taxMonthly),
  }));

  const openAddModal = () => {
    setEditingId(null);
    setNewSource({
      id: '',
      source_type: 'salary',
      source_name: '',
      amount: '',
      frequency: 'monthly',
      earner: 'Primary Earner',
      taxType: 'after_tax',
      taxRate: '0',
    });
    setShowAddModal(true);
  };

  const openEditModal = (source: IncomeSource) => {
    setEditingId(source.id);
    const resolvedType: 'after_tax' | 'pre_tax' =
      source.taxType === 'after_tax' ? 'after_tax' : 'pre_tax';
    const resolvedRate =
      source.taxRate !== undefined && source.taxRate !== ''
        ? source.taxRate
        : resolvedType === 'after_tax'
        ? '0'
        : String(effectiveTaxRate);
    setNewSource({
      ...source,
      taxType: resolvedType,
      taxRate: resolvedRate,
    });
    setShowAddModal(true);
  };

  const handleTaxTypeChange = (nextType: 'after_tax' | 'pre_tax') => {
    setNewSource((prev) => ({
      ...prev,
      taxType: nextType,
      taxRate:
        nextType === 'after_tax'
          ? '0'
          : !prev.taxRate || prev.taxRate === '0'
          ? String(effectiveTaxRate)
          : prev.taxRate,
    }));
  };

  const handleSaveSource = async () => {
    if (!newSource.source_name || !newSource.amount) return;
    try {
      const clampedRate = Math.max(0, Math.min(60, parseFloat(newSource.taxRate || '0') || 0));
      const { id: _id, ...rest } = newSource;
      const sourceData: Omit<IncomeItem, 'id'> = {
        ...rest,
        taxType: newSource.taxType || 'after_tax',
        taxRate: String(clampedRate),
      };
      if (editingId) {
        await updateIncome(editingId, sourceData);
      } else {
        await addIncome(sourceData);
      }
      setEditingId(null);
      setShowAddModal(false);
    } catch (error) {
      console.error('Error saving income source: ', error);
      alert('Failed to save income source.');
    }
  };

  const removeSource = async (source: IncomeSource) => {
    const ok = await confirm({
      title: 'Delete Income Source',
      message: `Are you sure you want to delete "${source.source_name || 'this income source'}"?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeIncome(source.id);
    } catch (error) {
      console.error('Error removing income source: ', error);
      alert('Failed to delete income source. Please refresh and try again.');
    }
  };

  const handleDefaultTaxRateInput = (raw: string) => {
    const parsed = parseFloat(raw);
    if (isNaN(parsed)) {
      updatePreferences({ effectiveTaxRate: 0 });
      return;
    }
    updatePreferences({ effectiveTaxRate: Math.max(0, Math.min(60, parsed)) });
  };

  // Live preview inside modal
  const modalPreview = getIncomeItemTaxBreakdown(newSource, effectiveTaxRate, true);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income Tracker"
        subtitle="Track after-tax take-home pay or pre-tax income with editable per-source tax rates"
        icon={DollarSign}
        accent="blue"
        actions={
          <button
            type="button"
            onClick={openAddModal}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-xs sm:text-sm font-semibold rounded-2xl hover:opacity-95 transition-opacity shadow-sm"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Income</span>
          </button>
        }
      />

      {/* Outcrowd Editorial Split Multi-Metric KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: 'Monthly Take-Home (Net)',
            value: formatMoney(totalNetMonthly, currency),
            badge: `${totalGrossMonthly > 0 ? ((totalNetMonthly / totalGrossMonthly) * 100).toFixed(1) : '100.0'}%`,
            badgeTone: 'up',
            caption: 'net retention',
            info: 'Total monthly after-tax income across all sources. After-Tax streams are counted at 100%; Pre-Tax streams deduct their configured tax rate.',
          },
          {
            label: 'Annual Take-Home',
            value: formatMoney(totalNetAnnual, currency),
            badge: `${sources.length} stream${sources.length === 1 ? '' : 's'}`,
            badgeTone: 'purple',
            caption: 'after-tax run rate',
            info: 'Annualized take-home cash flow (12 × Monthly Take-Home) across all active household income streams.',
          },
          {
            label: 'Monthly Gross Income',
            value: formatMoney(totalGrossMonthly, currency),
            badge: preferences.useNetIncome ? 'Net active' : 'Gross active',
            badgeTone: 'neutral',
            caption: `${formatMoney(totalGrossMonthly * 12, currency)}/yr`,
            info: 'Total pre-tax monthly household income used by lenders to calculate GDS and TDS ratios.',
          },
          {
            label: 'Est. Monthly Tax',
            value: formatMoney(totalTaxMonthly, currency),
            badge: `${totalGrossMonthly > 0 ? ((totalTaxMonthly / totalGrossMonthly) * 100).toFixed(1) : '0.0'}%`,
            badgeTone: totalTaxMonthly > 0 ? 'down' : 'neutral',
            caption: 'blended tax rate',
            info: 'Estimated monthly tax withheld on Pre-Tax income sources based on each stream’s tax rate (or your default tax rate).',
          },
        ]}
      />

      {/* Outcrowd Income Tax Funnel + Multi-Color Stream Channel Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <BentoFunnelCard
          className="lg:col-span-7"
          title="Gross-to-Paycheque Conversion Funnel"
          info="Breaks down your Gross Monthly Income into Net Monthly, Bi-Weekly (26/yr), and Weekly (52/yr) take-home pay."
          insightNote={
            <>
              Blended tax deduction across {sources.length} source{sources.length === 1 ? '' : 's'} is{' '}
              <strong>
                {totalGrossMonthly > 0 ? ((totalTaxMonthly / totalGrossMonthly) * 100).toFixed(1) : '0.0'}%
              </strong>{' '}
              ({formatMoney(totalTaxMonthly * 12, currency)}/yr).
            </>
          }
          stages={(() => {
            const base = Math.max(1, totalGrossMonthly);
            const biWeeklyNet = (totalNetAnnual / 26);
            const weeklyNet = (totalNetAnnual / 52);
            return [
              {
                id: 'gross-mo',
                label: 'Gross / Mo',
                valueFormatted: formatMoney(totalGrossMonthly, currency),
                heightPct: 100,
                isBaseline: true,
              },
              {
                id: 'net-mo',
                label: 'Net / Mo',
                valueFormatted: formatMoney(totalNetMonthly, currency),
                heightPct: Math.max(48, Math.min(88, (totalNetMonthly / base) * 100)),
                dropLabel: `${((totalTaxMonthly / base) * 100).toFixed(1)}% tax`,
              },
              {
                id: 'biweekly',
                label: 'Bi-Weekly Net',
                valueFormatted: formatMoney(biWeeklyNet, currency),
                heightPct: Math.max(34, Math.min(62, (biWeeklyNet / base) * 100)),
                dropLabel: '26x / yr',
              },
              {
                id: 'weekly',
                label: 'Weekly Net',
                valueFormatted: formatMoney(weeklyNet, currency),
                heightPct: Math.max(22, Math.min(40, (weeklyNet / base) * 100)),
                dropLabel: '52x / yr',
              },
            ];
          })()}
        />

        <BentoChannelBarsCard
          className="lg:col-span-5"
          title="Net Pay by Stream"
          info="Shows each income stream’s monthly take-home contribution and percentage share of total household net pay. Click any bar to edit."
          currency={currency}
          emptyText="No income streams added yet."
          rows={sources.slice(0, 5).map((src) => {
            const b = getIncomeItemTaxBreakdown(src, effectiveTaxRate, true);
            const share = totalNetMonthly > 0 ? (b.netMonthly / totalNetMonthly) * 100 : 0;
            return {
              id: src.id,
              label: src.source_name,
              value: Math.round(b.netMonthly),
              badge: `${share.toFixed(1)}%`,
              icon: Briefcase,
              iconTone: 'text-[#7C4DFF] bg-violet-50 dark:bg-violet-950/70 dark:text-violet-300',
              onClick: () => openEditModal(src),
            };
          })}
        />
      </div>

      {/* Default Tax Rate & After-Tax Estimator */}
      <Card
        title="Tax Settings & Take-Home Summary"
        subtitle="Set your default tax rate for pre-tax sources — individual sources can override this or be marked After-Tax"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="default-tax-rate"
                className="text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Default Tax Rate (%)
              </label>
              <div className="relative w-24">
                <input
                  id="default-tax-rate"
                  type="number"
                  min={0}
                  max={60}
                  step={0.5}
                  value={effectiveTaxRate}
                  onChange={(e) => handleDefaultTaxRateInput(e.target.value)}
                  className="w-full pl-3 pr-7 py-1.5 text-sm font-semibold tabular-nums text-right border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <Percent
                  className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            </div>
            <input
              type="range"
              aria-label="Default effective tax rate slider"
              min={0}
              max={60}
              step={0.5}
              value={effectiveTaxRate}
              onChange={(e) => handleDefaultTaxRateInput(e.target.value)}
              className="w-full accent-blue-600"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.useNetIncome}
                onChange={(e) => updatePreferences({ useNetIncome: e.target.checked })}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              <span>Use Net (After-Tax) income for cash flow &amp; deficit</span>
            </label>
          </div>
          <div className="p-4 bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900/60 rounded-xl text-center">
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold uppercase tracking-wider">
              Net Monthly Take-Home
            </p>
            <p className="text-2xl font-bold tabular-nums text-emerald-900 dark:text-emerald-100 mt-1">
              {formatMoney(totalNetMonthly, currency)}
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 tabular-nums">
              {formatMoney(totalNetAnnual, currency)}/yr
            </p>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
              Pre-Tax Equivalent / Mo
            </p>
            <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {formatMoney(totalGrossMonthly, currency)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Est. tax deducted: {formatMoney(totalTaxMonthly, currency)}/mo
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card
          title="Household Earner Breakdown"
          subtitle="Monthly net take-home vs. estimated tax by earner"
        >
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={earnerChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} vertical={false} />
                <XAxis dataKey="earner" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip content={<ChartTooltip currency={currency} formatter={(v) => formatMoney(v, currency)} />} />
                <Legend />
                <Bar dataKey="takeHome" stackId="a" fill="#059669" radius={[0, 0, 0, 0]} name="Net Take-Home" />
                <Bar dataKey="tax" stackId="a" fill="#F59E0B" radius={[4, 4, 0, 0]} name="Est. Tax" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 space-y-2">
            {earnerBreakdown.map((e) => (
              <div
                key={e.earner}
                className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#F4F6F9]/80 dark:bg-slate-800/50"
              >
                <span className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                  <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  {e.earner} ({e.sourceCount})
                </span>
                <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                  {formatMoney(e.netMonthly, currency)}/mo ({e.sharePercent.toFixed(0)}%)
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Take-Home Breakdown by Source" subtitle="Monthly after-tax contribution">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={breakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={74}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {breakdown.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {breakdown.map((item, index) => (
                <div key={index} className="flex items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                  </div>
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                    {formatMoney(item.value, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Income Sources List */}
      <Card
        title="Your Income Sources"
        subtitle="Drag boxes to organize · Click edit to switch After-Tax / Pre-Tax or change tax rate"
        headerAction={
          isIncomeOrderCustom ? (
            <button
              type="button"
              onClick={resetIncomeOrder}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset Order
            </button>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {orderedSources.map((source) => {
            const b = getIncomeItemTaxBreakdown(source, effectiveTaxRate, true);
            const isAfterTax = b.taxType === 'after_tax';
            return (
              <div
                key={source.id}
                {...getIncomeDragProps(source.id)}
                className={`p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-xl border border-slate-200/90 dark:border-slate-700/80 relative group flex flex-col justify-between ${
                  sources.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                } ${getIncomeDragClassName(source.id)}`}
              >
                <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
                  {sources.length > 1 && (
                    <span
                      className="p-1 text-slate-300 dark:text-slate-600 group-hover:text-slate-400 dark:group-hover:text-slate-400 cursor-grab"
                      title="Drag to reorder"
                      aria-hidden="true"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditModal(source)}
                    className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md transition-colors"
                    title="Edit income source"
                    aria-label={`Edit ${source.source_name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeSource(source)}
                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors"
                    title="Delete income source"
                    aria-label={`Delete ${source.source_name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-start gap-3 pr-16 mb-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${typeColors[source.source_type] || '#64748B'}18` }}
                    aria-hidden="true"
                  >
                    <div
                      className="w-3.5 h-3.5 rounded-full"
                      style={{ backgroundColor: typeColors[source.source_type] || '#64748B' }}
                    />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {source.source_name}
                    </h4>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 capitalize px-2 py-0.5 bg-slate-200/70 dark:bg-slate-700 rounded-md">
                        {source.source_type}
                      </span>
                      {source.earner && (
                        <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 px-2 py-0.5 bg-blue-50 dark:bg-blue-950/60 rounded-md">
                          {source.earner}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums ${
                          isAfterTax
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {isAfterTax
                          ? b.appliedTaxRate > 0
                            ? `After-Tax (${b.appliedTaxRate}% ref)`
                            : 'After-Tax (Net)'
                          : `Pre-Tax · ${b.appliedTaxRate}% tax`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-end justify-between pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                      {source.frequency}
                    </span>{' '}
                    · Entered {formatMoney(parseFloat(source.amount) || 0, currency)}
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(b.netMonthly, currency)}/mo
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAfterTax
                        ? 'Take-home (no extra tax)'
                        : `-${formatMoney(b.taxMonthly, currency)}/mo tax`}
                    </p>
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
        onClose={() => {
          setShowAddModal(false);
          setEditingId(null);
        }}
        title={editingId ? 'Edit Income Source' : 'Add Income Source'}
        subtitle="Choose whether this amount is After-Tax (take-home) or Pre-Tax, and set its tax rate"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddModal(false);
                setEditingId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveSource}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
            >
              {editingId ? 'Save Changes' : 'Add Income Source'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="income-source-name"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Source Name
            </label>
            <input
              id="income-source-name"
              type="text"
              value={newSource.source_name}
              onChange={(e) => setNewSource({ ...newSource, source_name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder="e.g., Acme Corp Salary"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="income-source-type"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Source Type
              </label>
              <select
                id="income-source-type"
                value={newSource.source_type}
                onChange={(e) => setNewSource({ ...newSource, source_type: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none"
              >
                <option value="salary">Salary</option>
                <option value="freelance">Freelance</option>
                <option value="investment">Investment</option>
                <option value="rental">Rental</option>
                <option value="benefits">Benefits</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="income-earner"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Family Member
              </label>
              <select
                id="income-earner"
                value={newSource.earner || 'Primary Earner'}
                onChange={(e) => setNewSource({ ...newSource, earner: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none"
              >
                <option value="Primary Earner">Primary Earner</option>
                <option value="Partner">Partner</option>
                <option value="Household">Household</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="income-amount"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Amount
              </label>
              <div className="relative">
                <DollarSign
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="income-amount"
                  type="number"
                  min={0}
                  step="any"
                  value={newSource.amount}
                  onChange={(e) => setNewSource({ ...newSource, amount: e.target.value })}
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="income-frequency"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Frequency
              </label>
              <select
                id="income-frequency"
                value={newSource.frequency}
                onChange={(e) => setNewSource({ ...newSource, frequency: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none"
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Bi-weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          {/* Per-Income Tax Treatment & Editable Tax Rate */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Tax Treatment
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleTaxTypeChange('after_tax')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                    (newSource.taxType || 'after_tax') === 'after_tax'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div>After-Tax (Net)</div>
                  <div className="text-[11px] font-normal opacity-80 mt-0.5">Already take-home pay</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleTaxTypeChange('pre_tax')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                    newSource.taxType === 'pre_tax'
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-800 dark:text-blue-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div>Pre-Tax (Gross)</div>
                  <div className="text-[11px] font-normal opacity-80 mt-0.5">Deduct tax rate below</div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="income-tax-rate"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Tax Rate (%)
                </label>
                <div className="relative">
                  <input
                    id="income-tax-rate"
                    type="number"
                    min={0}
                    max={60}
                    step={0.5}
                    value={newSource.taxRate ?? '0'}
                    onChange={(e) => setNewSource({ ...newSource, taxRate: e.target.value })}
                    className="w-full pl-3 pr-8 py-2 text-sm font-semibold tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <Percent
                    className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              </div>
              <div className="text-right tabular-nums pb-1">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Monthly Take-Home</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {formatMoney(modalPreview.netMonthly, currency)}/mo
                </p>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default IncomeTracker;
