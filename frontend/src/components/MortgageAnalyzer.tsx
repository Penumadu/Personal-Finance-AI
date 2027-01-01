import React, { useState, useEffect, useMemo } from 'react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import {
  DollarSign,
  Home,
  Building2,
  TrendingDown,
  Globe,
  Info,
  Leaf,
  BarChart3,
  X,
  Pencil,
  Calendar,
  Download,
  RotateCcw,
  Calculator,
  RefreshCw,
  TrendingUp,
  KeyRound,
  AlertTriangle,
  GripVertical,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import {
  BentoKpiStrip,
  BentoFunnelCard,
  BentoChannelBarsCard,
} from './ui/BentoPrimitives';
import { useAuth } from '../context/AuthContext';
import { useFinance, MortgageItem } from '../context/FinanceContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCardOrder } from '../lib/useCardOrder';
import {
  calculateMortgagePayment,
  getPropertyMonthlyExpenses,
  getMortgageSnapshotAsOf,
  buildMortgageAmortizationSchedule,
  getHouseholdHomeCarryingCost,
  getPropertyUse,
  formatMoney,
  formatDateSafe,
  getYearMonthKey,
} from '../lib/financeMath';

type Property = MortgageItem;

const MortgageAnalyzer: React.FC = () => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const {
    mortgages: properties,
    income,
    debts,
    creditCards,
    addMortgage,
    updateMortgage,
    removeMortgage,
    preferences,
    canadaRates,
    canadaRatesLoading,
    rateShockBps,
    setRateShockBps,
    refreshCanadaRates,
    ratesApiKey,
    setRatesApiKey,
  } = useFinance();
  const currency = preferences.currency;
  const {
    orderedItems: orderedProperties,
    isCustomOrder: isPropOrderCustom,
    resetOrder: resetPropOrder,
    getDragProps: getPropDragProps,
    getDragClassName: getPropDragClassName,
  } = useCardOrder('mortgages', properties, (p) => p.id, user?.uid);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(properties[0]?.id || null);
  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) || properties[0] || null,
    [properties, selectedPropertyId]
  );
  const [extraMonthly, setExtraMonthly] = useState<number>(250);
  const [annualLumpSum, setAnnualLumpSum] = useState<number>(2000);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'analysis' | 'schedule' | 'forecast'>('overview');
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(ratesApiKey);
  const [scheduleYear, setScheduleYear] = useState<string>('ALL');
  const [inspectMonthIndex, setInspectMonthIndex] = useState<number | null>(null);

  const rateOptions = useMemo(
    () => ({ bocRates: canadaRates, rateShockBps }),
    [canadaRates, rateShockBps]
  );

  const [newProperty, setNewProperty] = useState<Partial<Property>>({
    name: '',
    address: '',
    propertyValue: '',
    currentBalance: '',
    interestRate: '',
    monthlyPayment: '',
    propertyTaxAnnual: '',
    homeInsuranceMonthly: '',
    hoaMonthly: '',
    originalAmount: '',
    startDate: '',
    termMonths: '300',
    loanType: 'fixed',
    renewalDate: '',
    paymentFrequency: 'monthly',
    balanceAsOfDate: '',
    primeSpread: '',
    variablePaymentType: 'adjustable',
  });

  useEffect(() => {
    if (properties.length > 0 && (!selectedPropertyId || !properties.some((p) => p.id === selectedPropertyId))) {
      setSelectedPropertyId(properties[0].id);
      setInspectMonthIndex(null);
      setScheduleYear('ALL');
    } else if (properties.length === 0 && selectedPropertyId !== null) {
      setSelectedPropertyId(null);
    }
  }, [properties, selectedPropertyId]);

  const currentMonthKey = getYearMonthKey(new Date());

  // Live snapshots as of today for every property (including BoC variable-rate adjustments)
  const snapshotsById = useMemo(() => {
    const map: Record<string, ReturnType<typeof getMortgageSnapshotAsOf>> = {};
    properties.forEach((p) => {
      map[p.id] = getMortgageSnapshotAsOf(p, new Date(), rateOptions);
    });
    return map;
  }, [properties, rateOptions]);

  const selectedSnapshot = selectedProperty
    ? snapshotsById[selectedProperty.id] || getMortgageSnapshotAsOf(selectedProperty, new Date(), rateOptions)
    : null;

  // Point-in-time inspected row (defaults to today's month)
  const inspectedRow = useMemo(() => {
    if (!selectedSnapshot || selectedSnapshot.schedule.length === 0) return null;
    if (inspectMonthIndex !== null) {
      return selectedSnapshot.schedule[Math.min(Math.max(0, inspectMonthIndex - 1), selectedSnapshot.schedule.length - 1)] || null;
    }
    const idx = Math.max(0, Math.min(selectedSnapshot.monthsElapsed - 1, selectedSnapshot.schedule.length - 1));
    return selectedSnapshot.monthsElapsed > 0 ? selectedSnapshot.schedule[idx] : selectedSnapshot.schedule[0];
  }, [selectedSnapshot, inspectMonthIndex]);

  const activeInspectMonth = inspectMonthIndex !== null ? inspectMonthIndex : (selectedSnapshot?.monthsElapsed || 0);
  const isInspectingToday = inspectMonthIndex === null || inspectMonthIndex === selectedSnapshot?.monthsElapsed;

  // Market forecast data anchored to live Bank of Canada rates + user rate-shock stress test
  const marketForecast = useMemo(() => {
    const baseVar = Math.max(2.0, canadaRates.primeRate - 0.8 + rateShockBps / 100);
    const baseFix = Math.max(2.2, canadaRates.policyRate + 1.9);
    return [
      { month: 'Now', fixedRate: Number(baseFix.toFixed(2)), variableRate: Number(baseVar.toFixed(2)) },
      { month: '+1Q', fixedRate: Number(Math.max(2.0, baseFix - 0.1).toFixed(2)), variableRate: Number(Math.max(2.0, baseVar - 0.15).toFixed(2)) },
      { month: '+2Q', fixedRate: Number(Math.max(2.0, baseFix - 0.2).toFixed(2)), variableRate: Number(Math.max(2.0, baseVar - 0.3).toFixed(2)) },
      { month: '+3Q', fixedRate: Number(Math.max(2.0, baseFix - 0.25).toFixed(2)), variableRate: Number(Math.max(2.0, baseVar - 0.4).toFixed(2)) },
      { month: '+4Q', fixedRate: Number(Math.max(2.0, baseFix - 0.3).toFixed(2)), variableRate: Number(Math.max(2.0, baseVar - 0.5).toFixed(2)) },
    ];
  }, [canadaRates.policyRate, canadaRates.primeRate, rateShockBps]);

  const geopoliticalNotes = [
    { topic: 'Bank of Canada Policy', impact: 'Rate Cuts Expected', note: 'Gradual easing cycle keeps downward pressure on variable rates and renewals.' },
    { topic: 'US-Canada Trade Relations', impact: 'Stable', note: 'Steady cross-border trade supports predictable bond yields for fixed rates.' },
    { topic: 'Inflation Trajectory', impact: 'Moderate', note: 'CPI near the 2% target gives central banks room to maintain accommodative rates.' },
    { topic: 'Housing Inventory', impact: 'Downward Pressure', note: 'Higher urban supply encourages lenders to compete aggressively on renewal discounts.' },
  ];

  const getProgressionChartData = (property: Property) => {
    const snap = snapshotsById[property.id] || getMortgageSnapshotAsOf(property);
    const sched = snap.schedule;
    if (sched.length === 0) return [];
    const step = sched.length > 180 ? 12 : sched.length > 96 ? 6 : 3;
    const points: { label: string; balance: number; equity: number }[] = [
      {
        label: 'Start',
        balance: Math.round(snap.originalBalance),
        equity: Math.max(0, Math.round(snap.propertyValue - snap.originalBalance)),
      },
    ];
    for (let i = 0; i < sched.length; i++) {
      if ((i + 1) % step === 0 || i === sched.length - 1 || sched[i].dateISO.slice(0, 7) === currentMonthKey) {
        points.push({
          label: sched[i].label,
          balance: Math.round(sched[i].closingBalance),
          equity: Math.round(sched[i].equity),
        });
      }
    }
    return points;
  };

  const simulatePrepayment = (property: Property, extraMo: number, lumpSumYr: number) => {
    const baseSched = buildMortgageAmortizationSchedule(property, 0, 0, rateOptions);
    const accelSched = buildMortgageAmortizationSchedule(property, extraMo, lumpSumYr, rateOptions);
    const baseInterest = baseSched.length > 0 ? baseSched[baseSched.length - 1].cumulativeInterest : 0;
    const accelInterest = accelSched.length > 0 ? accelSched[accelSched.length - 1].cumulativeInterest : 0;
    return {
      baselineMonths: baseSched.length,
      acceleratedMonths: accelSched.length,
      monthsSaved: Math.max(0, baseSched.length - accelSched.length),
      interestSaved: Math.max(0, Math.round(baseInterest - accelInterest)),
    };
  };

  const getRefinanceRecommendations = (property: Property) => {
    const recommendations: any[] = [];
    const snap = snapshotsById[property.id] || getMortgageSnapshotAsOf(property, new Date(), rateOptions);
    const currentRate = snap.effectiveInterestRate || parseFloat(property.interestRate) || 0;
    const balance = snap.liveBalance;
    const marketRate = 4.85;
    const renewalDate = new Date(property.renewalDate);
    const monthsToRenewal = isNaN(renewalDate.getTime())
      ? 24
      : Math.max(0, Math.round((renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30)));

    if (currentRate > marketRate + 0.5 && balance > 0) {
      const monthlySavings = (balance * (currentRate - marketRate) / 100) / 12;
      const yearlySavings = monthlySavings * 12;
      const totalInterestSaved = monthlySavings * 60;
      const estClosingCosts = 2500;

      if (monthsToRenewal >= 6) {
        const estimatedPenalty = Math.round(balance * 0.03);
        const breakEvenMonths = monthlySavings > 0 ? Math.ceil((estClosingCosts + estimatedPenalty) / monthlySavings) : 99;
        recommendations.push({
          type: 'high_rate',
          title: 'Refinance Opportunity',
          description: `Your rate of ${currentRate}% is above today's market (~${marketRate}%) on your live balance of ${formatMoney(balance, currency)}.`,
          potential: Math.round(monthlySavings),
          impactLabel: 'per month',
          steps: [
            'Request a payout statement to confirm your exact prepayment penalty (IRD or 3 months interest).',
            `Compare quotes at RateHub.ca or Nesto — target ~${marketRate}% for a 5-year fixed.`,
            `Verify break-even: With ~${formatMoney(estimatedPenalty, currency)} penalty, break-even is ~${breakEvenMonths} months.`,
            'Ask your current lender about a "blend-and-extend" to reduce early break penalties.',
          ],
          breakdown: [
            { label: 'Monthly Savings', value: formatMoney(monthlySavings, currency) },
            { label: 'Yearly Savings', value: formatMoney(yearlySavings, currency) },
            { label: 'Est. Penalty', value: formatMoney(estimatedPenalty, currency) },
            { label: 'Break-Even', value: `${breakEvenMonths} months` },
          ],
        });
      } else {
        recommendations.push({
          type: 'high_rate',
          title: 'Immediate Renewal Strategy',
          description: `Your mortgage renews in ${monthsToRenewal} months. Switch lenders at renewal for a lower rate with ZERO prepayment penalty.`,
          potential: Math.round(monthlySavings),
          impactLabel: 'per month',
          steps: [
            'Never auto-renew at your bank\'s posted rate — always compare competing quotes.',
            'Lock in a 120-day rate hold now to protect against rate spikes.',
            'Compare a broker (Dominion Lending), digital lender (Nesto), and your current bank.',
          ],
          breakdown: [
            { label: 'Months to Renewal', value: `${monthsToRenewal}` },
            { label: 'Balance at Renewal', value: formatMoney(snap.balanceAtRenewal || balance, currency) },
            { label: 'Prepayment Penalty', value: '$0 (at renewal)' },
            { label: '5-Year Savings', value: formatMoney(totalInterestSaved, currency) },
          ],
        });
      }
    }

    if (property.paymentFrequency === 'monthly' && balance > 0) {
      const accelSim = simulatePrepayment({ ...property, paymentFrequency: 'accelerated' }, 0, 0);
      const baseSched = buildMortgageAmortizationSchedule(property, 0, 0);
      const baseInterest = baseSched.length > 0 ? baseSched[baseSched.length - 1].cumulativeInterest : 0;
      const accelSched = buildMortgageAmortizationSchedule({ ...property, paymentFrequency: 'accelerated' }, 0, 0);
      const accelInterest = accelSched.length > 0 ? accelSched[accelSched.length - 1].cumulativeInterest : 0;
      const exactSaved = Math.max(0, Math.round(baseInterest - accelInterest));
      const exactMonthsSaved = Math.max(0, baseSched.length - accelSched.length);

      recommendations.push({
        type: 'accelerate',
        title: 'Switch to Accelerated Bi-Weekly',
        description: 'Paying half your monthly payment every two weeks equals one extra full payment per year, calculated specifically for this mortgage.',
        potential: exactSaved,
        impactLabel: 'interest saved',
        steps: [
          'Contact your lender to switch payment frequency to Accelerated Bi-Weekly.',
          'Align withdrawals with your family paycheques for easier budgeting.',
          `This shaves ~${(exactMonthsSaved / 12).toFixed(1)} years off your remaining amortization.`,
        ],
        breakdown: [
          { label: 'Extra Payment/Year', value: '1 Full Payment' },
          { label: 'Time Saved', value: `${(exactMonthsSaved / 12).toFixed(1)} yrs` },
          { label: 'New Payoff', value: accelSched[accelSched.length - 1]?.label || `${accelSim.acceleratedMonths} mo` },
          { label: 'Total Interest Saved', value: formatMoney(exactSaved, currency) },
        ],
      });
    }

    const propVal = parseFloat(property.propertyValue || '0') || 0;
    const ltv = propVal > 0 ? (balance / propVal) * 100 : 100;
    if (ltv < 65 && propVal > 0) {
      const availableEquity = Math.round(propVal * 0.8 - balance);
      recommendations.push({
        type: 'equity_access',
        title: 'Healthy Home Equity Available',
        description: `With ${(100 - ltv).toFixed(0)}% equity today (${formatMoney(snap.equityToday, currency)}), you have borrowing capacity up to ${formatMoney(availableEquity, currency)} if ever needed.`,
        potential: availableEquity,
        impactLabel: 'available (HELOC)',
        steps: [
          'Keep an emergency HELOC only as a low-cost backup — avoid carrying balances for wants.',
          'Use equity strictly for value-adding renovations or disciplined investments.',
        ],
        breakdown: [
          { label: 'Live LTV Ratio', value: `${ltv.toFixed(1)}%` },
          { label: 'Available Equity (80% LTV)', value: formatMoney(availableEquity, currency) },
          { label: 'Typical HELOC Rate', value: 'Prime + 0.5%' },
        ],
      });
    }

    return recommendations;
  };

  const openAddProperty = () => {
    setEditingPropertyId(null);
    setNewProperty({
      name: '',
      address: '',
      propertyValue: '',
      currentBalance: '',
      interestRate: '',
      monthlyPayment: '',
      propertyTaxAnnual: '',
      homeInsuranceMonthly: '',
      hoaMonthly: '',
      originalAmount: '',
      startDate: new Date().toISOString().split('T')[0],
      termMonths: '300',
      loanType: 'fixed',
      renewalDate: new Date(Date.now() + 365 * 5 * 86400000).toISOString().split('T')[0],
      paymentFrequency: 'monthly',
      balanceAsOfDate: '',
      primeSpread: '',
      variablePaymentType: 'adjustable',
      propertyUse: 'primary',
    });
    setShowAddProperty(true);
  };

  const openEditProperty = (property: Property, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingPropertyId(property.id);
    setNewProperty({ ...property });
    setShowAddProperty(true);
  };

  const handleAutoCalculatePayment = () => {
    const principal = parseFloat(newProperty.originalAmount || newProperty.currentBalance || '0') || 0;
    const rate = parseFloat(newProperty.interestRate || '0') || 0;
    const months = parseInt(newProperty.termMonths || '300', 10) || 300;
    const pmt = calculateMortgagePayment(principal, rate, months, newProperty.loanType || 'fixed');
    if (pmt > 0) {
      setNewProperty((prev) => ({ ...prev, monthlyPayment: pmt.toFixed(2) }));
    }
  };

  const handleSaveProperty = async () => {
    const trimmedName = (newProperty.name || '').trim();
    if (!trimmedName || !(newProperty.propertyValue || newProperty.currentBalance || newProperty.originalAmount)) return;
    const today = new Date().toISOString().split('T')[0];
    const defaultRenewal = new Date(Date.now() + 365 * 5 * 86400000).toISOString().split('T')[0];
    const orig = newProperty.originalAmount || newProperty.currentBalance || '0';
    const curr = newProperty.currentBalance ?? orig;
    const origNum = parseFloat(orig) || 0;
    const currNum = parseFloat(curr) || 0;
    const rate = newProperty.interestRate || (currNum <= 0 ? '0' : '5.0');
    const term = newProperty.termMonths || '300';
    const loanType = newProperty.loanType || 'fixed';
    const computedPmt =
      currNum <= 0 && origNum <= 0
        ? 0
        : calculateMortgagePayment(origNum || currNum, parseFloat(rate) || 0, parseInt(term, 10) || 300, loanType);

    const payload: Omit<Property, 'id'> = {
      name: trimmedName,
      address: (newProperty.address || '').trim() || 'Address not specified',
      propertyValue: newProperty.propertyValue || orig || '0',
      currentBalance: curr || '0',
      interestRate: rate,
      monthlyPayment:
        newProperty.monthlyPayment !== undefined && String(newProperty.monthlyPayment).trim() !== ''
          ? newProperty.monthlyPayment
          : computedPmt > 0
          ? computedPmt.toFixed(2)
          : '0',
      propertyTaxAnnual: newProperty.propertyTaxAnnual || '0',
      homeInsuranceMonthly: newProperty.homeInsuranceMonthly || '0',
      hoaMonthly: newProperty.hoaMonthly || '0',
      originalAmount: orig,
      startDate: newProperty.startDate || today,
      termMonths: term,
      loanType,
      renewalDate: newProperty.renewalDate || defaultRenewal,
      paymentFrequency: newProperty.paymentFrequency || 'monthly',
      balanceAsOfDate: newProperty.balanceAsOfDate || '',
      primeSpread: newProperty.primeSpread || '',
      variablePaymentType: newProperty.variablePaymentType || 'adjustable',
      propertyUse: newProperty.propertyUse || 'primary',
    };

    try {
      if (editingPropertyId) {
        await updateMortgage(editingPropertyId, payload);
        setSelectedPropertyId(editingPropertyId);
      } else {
        const created = await addMortgage(payload);
        setSelectedPropertyId(created.id);
      }
      setEditingPropertyId(null);
      setShowAddProperty(false);
    } catch (error) {
      console.error('Error saving property:', error);
      alert('Failed to save property.');
    }
  };

  const removeProperty = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: 'Delete Property',
      message: 'Are you sure you want to delete this property and its mortgage details?',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeMortgage(id);
    } catch (error) {
      console.error('Error removing property:', error);
      alert('Failed to delete property. Please try again.');
    }
  };

  const totalPortfolioValue = properties.reduce((sum, p) => sum + (parseFloat(p.propertyValue) || 0), 0);
  const totalLiveMortgageBalance = properties.reduce(
    (sum, p) => sum + (snapshotsById[p.id]?.liveBalance ?? (parseFloat(p.currentBalance) || 0)),
    0
  );
  const totalMonthlyMortgagePI = properties.reduce(
    (sum, p) => sum + (snapshotsById[p.id]?.currentMonthPayment ?? (parseFloat(p.monthlyPayment) || 0)),
    0
  );
  const totalEquity = totalPortfolioValue - totalLiveMortgageBalance;
  const weightedAvgRate =
    totalLiveMortgageBalance > 0
      ? properties.reduce((sum, p) => {
          const snap = snapshotsById[p.id];
          const bal = snap?.liveBalance ?? (parseFloat(p.currentBalance) || 0);
          const effRate = snap?.effectiveInterestRate ?? (parseFloat(p.interestRate) || 0);
          return sum + effRate * bal;
        }, 0) / totalLiveMortgageBalance
      : 0;

  const totalOtherLoansBalance = debts.reduce((sum, d) => sum + (parseFloat(d.balance) || 0), 0);
  const totalOtherLoansPayment = debts.reduce((sum, d) => sum + (parseFloat(d.minimum_payment) || 0), 0);
  const totalCreditCardBalance = creditCards.reduce((sum, cc) => sum + (parseFloat(cc.balance) || 0), 0);
  const totalNonMortgageDebt = totalOtherLoansBalance + totalCreditCardBalance;
  const totalAllOutstandingLoans = totalLiveMortgageBalance + totalNonMortgageDebt;

  const homeCarrying = useMemo(
    () =>
      getHouseholdHomeCarryingCost(
        properties,
        income,
        preferences.effectiveTaxRate,
        preferences.useNetIncome,
        rateOptions
      ),
    [properties, income, preferences.effectiveTaxRate, preferences.useNetIncome, rateOptions]
  );

  const exportScheduleCsv = () => {
    if (!selectedProperty || !selectedSnapshot) return;
    const rows = [
      ['Month #', 'Month', 'Rate %', 'Opening Balance', 'Payment', 'Principal', 'Interest', 'Ending Balance', 'Equity', 'LTV %'],
      ...selectedSnapshot.schedule.map((r) => [
        r.monthIndex,
        r.label,
        r.effectiveRate.toFixed(2),
        r.openingBalance.toFixed(2),
        r.payment.toFixed(2),
        r.principalPaid.toFixed(2),
        r.interestPaid.toFixed(2),
        r.closingBalance.toFixed(2),
        r.equity.toFixed(2),
        r.ltv.toFixed(1),
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedProperty.name.replace(/\s+/g, '_')}_schedule.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const availableScheduleYears = useMemo(() => {
    if (!selectedSnapshot) return [];
    return Array.from(new Set(selectedSnapshot.schedule.map((r) => String(r.year))));
  }, [selectedSnapshot]);

  const filteredSchedule = useMemo(() => {
    if (!selectedSnapshot) return [];
    if (scheduleYear === 'ALL') return selectedSnapshot.schedule;
    return selectedSnapshot.schedule.filter((r) => String(r.year) === scheduleYear);
  }, [selectedSnapshot, scheduleYear]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mortgage Analyzer"
        subtitle="Live month-on-month balances, equity tracking & all-in home expenses"
        icon={Building2}
        accent="blue"
        actions={
          <button
            type="button"
            onClick={openAddProperty}
            className="w-full sm:w-auto px-4 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-xs sm:text-sm rounded-2xl font-semibold hover:opacity-95 transition-opacity shadow-sm flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>Add Property</span>
          </button>
        }
      />

      {/* Outcrowd Editorial Split Multi-Metric KPI Strip */}
      <BentoKpiStrip
        items={[
          {
            label: 'Real Estate Portfolio',
            value: formatMoney(totalPortfolioValue, currency),
            badge: `${properties.length} home${properties.length === 1 ? '' : 's'}`,
            badgeTone: 'purple',
            caption: `${totalPortfolioValue > 0 ? ((totalEquity / totalPortfolioValue) * 100).toFixed(1) : '0.0'}% equity`,
            info: 'Combined estimated market value of all tracked primary residences and rental properties.',
          },
          {
            label: 'Live Mortgage Debt',
            value: formatMoney(totalLiveMortgageBalance, currency),
            badge: `${weightedAvgRate.toFixed(2)}% avg`,
            badgeTone: 'neutral',
            caption: `${formatMoney(totalAllOutstandingLoans, currency)} all debt`,
            info: 'Auto-amortized mortgage balance as of today, accounting for payments made since your balance-as-of date and any BoC Prime rate shifts.',
          },
          {
            label: 'Live Home Equity',
            value: formatMoney(totalEquity, currency),
            badge: `${totalPortfolioValue > 0 ? ((totalEquity / totalPortfolioValue) * 100).toFixed(1) : '0.0'}%`,
            badgeTone: totalEquity >= 0 ? 'up' : 'down',
            caption: 'unlocked value',
            info: 'Estimated ownership stake across your properties (Total Property Value minus Live Mortgage Balance).',
          },
          {
            label: 'Net Home Carry / Mo',
            value: `${formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}/mo`,
            badge: homeCarrying.netCarryingCostMonthly <= 0 ? 'Cash Positive' : `Rent +${formatMoney(homeCarrying.rentalIncomeMonthly, currency)}`,
            badgeTone: homeCarrying.netCarryingCostMonthly <= 0 ? 'up' : 'neutral',
            caption: 'after rental offset',
            info: 'Full monthly PITI + HOA carrying costs across all properties minus monthly rental income.',
          },
        ]}
      />

      {/* Outcrowd Home Equity Funnel + Multi-Color Property Debt Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <BentoFunnelCard
          className="lg:col-span-7"
          title="Property Value-to-Equity Breakdown"
          info="Compares total property market value against live amortized mortgage debt and unlocked home equity."
          insightNote={
            <>
              Across {properties.length} propert{properties.length === 1 ? 'y' : 'ies'}, your live LTV is{' '}
              <strong>
                {totalPortfolioValue > 0 ? ((totalLiveMortgageBalance / totalPortfolioValue) * 100).toFixed(1) : '0.0'}%
              </strong>{' '}
              with <strong>{formatMoney(homeCarrying.principalBuiltMonthly, currency)}/mo</strong> going directly to principal.
            </>
          }
          stages={(() => {
            const base = Math.max(1, totalPortfolioValue);
            const postMort = Math.max(0, totalPortfolioValue - totalLiveMortgageBalance);
            const netAfterAllDebt = Math.max(0, postMort - totalNonMortgageDebt);
            return [
              {
                id: 'prop-val',
                label: 'Home Value',
                valueFormatted: formatMoney(totalPortfolioValue, currency),
                heightPct: 100,
                isBaseline: true,
              },
              {
                id: 'home-eq',
                label: 'Home Equity',
                valueFormatted: formatMoney(totalEquity, currency),
                heightPct: Math.max(26, Math.min(88, (postMort / base) * 100)),
                dropLabel: `${((totalLiveMortgageBalance / base) * 100).toFixed(1)}% LTV`,
                isAdverse: totalEquity < 0,
              },
              {
                id: 'net-after-all',
                label: 'Net After All Debt',
                valueFormatted: formatMoney(netAfterAllDebt, currency),
                heightPct: Math.max(22, Math.min(78, (netAfterAllDebt / base) * 100)),
                dropLabel: `${(postMort > 0 ? (totalNonMortgageDebt / postMort) * 100 : 0).toFixed(1)}% other`,
              },
              {
                id: 'mo-prin',
                label: 'Monthly Equity Built',
                valueFormatted: `+${formatMoney(homeCarrying.principalBuiltMonthly, currency)}/mo`,
                heightPct: 28,
                dropLabel: `${weightedAvgRate.toFixed(2)}% APR`,
              },
            ];
          })()}
        />

        <BentoChannelBarsCard
          className="lg:col-span-5"
          title="Balance by Mortgage"
          info="Compares the live amortized remaining mortgage balance across each tracked property. Click a bar to inspect that property."
          currency={currency}
          emptyText="No properties added yet."
          rows={properties.slice(0, 5).map((p) => {
            const snap = snapshotsById[p.id];
            const bal = snap?.liveBalance ?? (parseFloat(p.currentBalance) || 0);
            const rate = snap?.effectiveInterestRate ?? (parseFloat(p.interestRate) || 0);
            return {
              id: p.id,
              label: p.name,
              value: Math.round(bal),
              badge: `${rate.toFixed(2)}%`,
              icon: Building2,
              iconTone: 'text-[#1D9BF0] bg-sky-50 dark:bg-sky-950/70 dark:text-sky-300',
              onClick: () => setSelectedPropertyId(p.id),
            };
          })}
        />
      </div>

      {/* Total Outstanding Mortgage Loans & Other Loans Breakdown */}
      <Card
        title="Household Outstanding Loans Summary"
        subtitle={`Combined debt load across ${properties.length} mortgage${properties.length === 1 ? '' : 's'}, ${debts.length} installment loan${debts.length === 1 ? '' : 's'}, and ${creditCards.length} credit card${creditCards.length === 1 ? '' : 's'}`}
        headerAction={
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
            Avg Mortgage Rate: {weightedAvgRate.toFixed(2)}%
          </span>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Mortgage Loans ({properties.length})</span>
              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                {formatMoney(totalMonthlyMortgagePI, currency)}/mo P&amp;I
              </span>
            </div>
            <p className="text-lg font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {formatMoney(totalLiveMortgageBalance, currency)}
            </p>
            <div className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {properties.map((p) => {
                const snap = snapshotsById[p.id];
                const bal = snap?.liveBalance ?? (parseFloat(p.currentBalance) || 0);
                const rate = snap?.effectiveInterestRate ?? (parseFloat(p.interestRate) || 0);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="truncate">{p.name} ({rate.toFixed(2)}%)</span>
                    <span className="font-semibold shrink-0">{formatMoney(bal, currency)}</span>
                  </div>
                );
              })}
              {properties.length === 0 && <span className="text-slate-400">No mortgages added</span>}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-amber-100 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Other Loans ({debts.length})</span>
              <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                {formatMoney(totalOtherLoansPayment, currency)}/mo min
              </span>
            </div>
            <p className="text-lg font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {formatMoney(totalOtherLoansBalance, currency)}
            </p>
            <div className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {debts.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="truncate">{d.name} ({(parseFloat(d.interest_rate) || 0).toFixed(2)}%)</span>
                  <span className="font-semibold shrink-0">{formatMoney(parseFloat(d.balance) || 0, currency)}</span>
                </div>
              ))}
              {debts.length === 0 && <span className="text-slate-400">No auto, student, or personal loans</span>}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-rose-100 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Credit Cards ({creditCards.length})</span>
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                Total All Debt
              </span>
            </div>
            <p className="text-lg font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {formatMoney(totalCreditCardBalance, currency)}
            </p>
            <div className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {creditCards.map((cc) => (
                <div key={cc.id} className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="truncate">{cc.card_name} ({(parseFloat(cc.apr) || 0).toFixed(1)}% APR)</span>
                  <span className="font-semibold shrink-0">{formatMoney(parseFloat(cc.balance) || 0, currency)}</span>
                </div>
              ))}
              {creditCards.length === 0 && <span className="text-slate-400">No credit card balances</span>}
            </div>
          </div>
        </div>
      </Card>

      {/* Monthly Cost Basis for Carrying Homes vs Rental Income */}
      <Card
        title="Monthly Cost Basis for Carrying Homes (vs. Rents Coming In)"
        subtitle="Full PITI + HOA carrying costs offset by monthly rental income"
        headerAction={
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full tabular-nums ${
              homeCarrying.netCarryingCostMonthly <= 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
            }`}
          >
            {homeCarrying.netCarryingCostMonthly <= 0 ? 'Net Rental Surplus: +' : 'Net Cost Basis: '}
            {formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}/mo
          </span>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Mortgage P&amp;I</p>
            <p className="text-base font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatMoney(homeCarrying.mortgagePI, currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {formatMoney(homeCarrying.interestCostMonthly, currency)} int · {formatMoney(homeCarrying.principalBuiltMonthly, currency)} prin
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Property Tax</p>
            <p className="text-base font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatMoney(homeCarrying.propertyTaxMonthly, currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {formatMoney(homeCarrying.propertyTaxMonthly * 12, currency)}/yr
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Insurance &amp; HOA</p>
            <p className="text-base font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatMoney(homeCarrying.insuranceMonthly + homeCarrying.hoaMonthly, currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Ins {formatMoney(homeCarrying.insuranceMonthly, currency)} · HOA {formatMoney(homeCarrying.hoaMonthly, currency)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Gross Carrying Cost</p>
            <p className="text-base font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatMoney(homeCarrying.grossCarryingCostMonthly, currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {formatMoney(homeCarrying.grossCarryingCostMonthly * 12, currency)}/yr total
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50">
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Rents Coming In</p>
            <p className="text-base font-heading font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              +{formatMoney(homeCarrying.rentalIncomeMonthly, currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
              {homeCarrying.rentalStreams.length > 0
                ? `${homeCarrying.rentalStreams.length} rental stream${homeCarrying.rentalStreams.length === 1 ? '' : 's'}`
                : 'No rental streams'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50">
            <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
              {homeCarrying.netCarryingCostMonthly <= 0 ? 'Net Cash Profit' : 'Net Cost Basis'}
            </p>
            <p className="text-base font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {homeCarrying.netCarryingCostMonthly <= 0 ? '+' : ''}
              {formatMoney(Math.abs(homeCarrying.netCarryingCostMonthly), currency)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              After equity: {formatMoney(homeCarrying.economicCostMonthly, currency)}/mo
            </p>
          </div>
        </div>

        {/* Primary Residence vs Rental Property Split */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                Primary Residence ({homeCarrying.primary.count})
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 tabular-nums">
                Balance {formatMoney(homeCarrying.primary.totalBalance, currency)} · P&amp;I{' '}
                {formatMoney(homeCarrying.primary.mortgagePI, currency)} + Expenses{' '}
                {formatMoney(homeCarrying.primary.otherExpenses, currency)}
              </p>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {formatMoney(homeCarrying.primary.grossCostMonthly, currency)}/mo
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                +{formatMoney(homeCarrying.primary.principalBuiltMonthly, currency)} equity/mo
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Rental Properties ({homeCarrying.rental.count})
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 tabular-nums">
                Rent +{formatMoney(homeCarrying.rental.rentalIncomeMonthly, currency)} vs Cost{' '}
                {formatMoney(homeCarrying.rental.grossCostMonthly, currency)} · Bal{' '}
                {formatMoney(homeCarrying.rental.totalBalance, currency)}
              </p>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <p
                className={`text-sm font-bold ${
                  homeCarrying.rental.netCashFlowMonthly >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {homeCarrying.rental.netCashFlowMonthly >= 0 ? '+' : ''}
                {formatMoney(homeCarrying.rental.netCashFlowMonthly, currency)}/mo
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Net Rental Cash Flow</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Bank of Canada Live Rates & Variable-Rate Hike Simulator */}
      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Bank of Canada Policy Rate
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    canadaRates.source === 'fallback_cache'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  {canadaRates.source === 'fallback_cache' ? 'Cached' : 'Live BoC API'}
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-heading font-bold tabular-nums text-slate-900 dark:text-white">
                  {canadaRates.policyRate.toFixed(2)}%
                </span>
                {canadaRates.lastChangeBps !== 0 && (
                  <span
                    className={`text-xs font-bold tabular-nums px-1.5 py-0.5 rounded ${
                      canadaRates.lastChangeBps > 0
                        ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {canadaRates.lastChangeBps > 0 ? '+' : ''}
                    {canadaRates.lastChangeBps} bps
                  </span>
                )}
              </div>
            </div>

            <div className="h-9 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Canada Prime Rate
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-heading font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {(canadaRates.primeRate + rateShockBps / 100).toFixed(2)}%
                </span>
                <span className="text-[11px] text-slate-400">
                  as of {formatDateSafe(canadaRates.asOfDate)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void refreshCanadaRates(true)}
              disabled={canadaRatesLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${canadaRatesLoading ? 'animate-spin' : ''}`} />
              {canadaRatesLoading ? 'Updating...' : 'Refresh BoC Rates'}
            </button>
            <button
              onClick={() => {
                setApiKeyDraft(ratesApiKey);
                setShowApiConfig((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              API Key
            </button>
          </div>
        </div>

        {/* Variable-Rate Hike Simulator */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-red-500" />
              BoC Rate Hike Stress Test (Applies to Variable &amp; HELOC Loans)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Variable rates automatically track Bank of Canada changes; select a hike below to see payment &amp; balance impact.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[-25, 0, 25, 50, 75, 100, 150].map((bps) => {
              const active = rateShockBps === bps;
              const label = bps === 0 ? 'Live (0 bps)' : `${bps > 0 ? '+' : ''}${bps} bps`;
              return (
                <button
                  key={bps}
                  onClick={() => setRateShockBps(bps)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition-all ${
                    active
                      ? bps > 0
                        ? 'bg-red-600 text-white shadow-sm'
                        : bps < 0
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {showApiConfig && (
          <div className="mt-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Optional Rates API Key (Official Bank of Canada Valet API is free &amp; requires no key)
              </label>
              <input
                type="password"
                placeholder="Optional custom provider API key (leave blank for official BoC Valet API)"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <button
              onClick={() => {
                setRatesApiKey(apiKeyDraft);
                void refreshCanadaRates(true, apiKeyDraft);
                setShowApiConfig(false);
              }}
              className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors shrink-0"
            >
              Save &amp; Sync
            </button>
          </div>
        )}
      </Card>

      {/* Tabs */}
      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'analysis', label: 'Balance & Prepayment' },
          { id: 'schedule', label: 'Monthly Schedule' },
          { id: 'forecast', label: 'Market Forecast' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Properties List */}
        <div className="space-y-4 min-w-0">
          <Card
            title="Your Properties"
            subtitle="Drag to organize · Balances auto-deducted monthly"
            headerAction={
              isPropOrderCustom ? (
                <button
                  type="button"
                  onClick={resetPropOrder}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              ) : undefined
            }
          >
            <div className="space-y-3">
              {orderedProperties.map((property) => {
                const snap = snapshotsById[property.id];
                const liveBal = snap ? snap.liveBalance : parseFloat(property.currentBalance) || 0;
                const equity = snap ? snap.equityToday : (parseFloat(property.propertyValue) || 0) - liveBal;
                const paidPct = snap && snap.originalBalance > 0 ? Math.min(100, (snap.principalPaidToDate / snap.originalBalance) * 100) : 0;
                const liveRate = snap ? snap.effectiveInterestRate : parseFloat(property.interestRate) || 0;
                const livePayment = snap && snap.currentMonthPayment > 0 ? snap.currentMonthPayment : parseFloat(property.monthlyPayment) || 0;
                const renewalLabel = formatDateSafe(property.renewalDate, 'en-CA', { year: 'numeric', month: 'short', day: 'numeric' });

                return (
                  <div
                    key={property.id}
                    {...getPropDragProps(property.id)}
                    onClick={() => {
                      setSelectedPropertyId(property.id);
                      setInspectMonthIndex(null);
                      setScheduleYear('ALL');
                    }}
                    className={`relative group p-4 rounded-xl border cursor-pointer transition-all ${
                      selectedProperty?.id === property.id
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    } ${getPropDragClassName(property.id)}`}
                  >
                    <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      {properties.length > 1 && (
                        <span
                          className="p-1 text-slate-300 dark:text-slate-600 hover:text-slate-500 cursor-grab"
                          title="Drag to reorder"
                          aria-hidden="true"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => openEditProperty(property, e)}
                        className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-md transition-colors"
                        title="Edit property"
                        aria-label={`Edit ${property.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => removeProperty(property.id, e)}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md transition-colors"
                        title="Delete property"
                        aria-label={`Delete ${property.name}`}
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex items-start justify-between pr-12">
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-white">{property.name}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{property.address}</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            getPropertyUse(property) === 'rental'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {getPropertyUse(property)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            property.loanType === 'fixed'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : property.loanType === 'variable'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                          }`}
                        >
                          {property.loanType}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Live Balance</span>
                        <span className="font-bold tabular-nums text-slate-900 dark:text-white">{formatMoney(liveBal, currency)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Home Equity</span>
                        <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(equity, currency)}</span>
                      </div>
                    </div>

                    {/* Bold Highlighted Key Mortgage Terms: Rate, Payment & Renewal */}
                    <div className="mt-3 grid grid-cols-3 gap-1.5 text-xs items-stretch">
                      <div className="px-2.5 py-2 rounded-lg bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/70">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                          Rate
                        </span>
                        <span className="block font-extrabold tabular-nums text-indigo-950 dark:text-indigo-100 mt-0.5">
                          {liveRate.toFixed(2)}%
                        </span>
                        {snap && (property.loanType === 'variable' || property.loanType === 'heloc') && Math.abs(snap.effectiveInterestRate - snap.baseInterestRate) >= 0.01 && (
                          <span
                            className={`inline-block mt-0.5 text-[9px] font-bold px-1 py-0.5 rounded ${
                              snap.effectiveInterestRate > snap.baseInterestRate
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            {snap.effectiveInterestRate > snap.baseInterestRate ? '+' : ''}
                            {(snap.effectiveInterestRate - snap.baseInterestRate).toFixed(2)}% BoC
                          </span>
                        )}
                      </div>
                      <div className="px-2.5 py-2 rounded-lg bg-sky-50/90 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/70">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-300">
                          Payment
                        </span>
                        <span className="block font-extrabold tabular-nums text-sky-950 dark:text-sky-100 mt-0.5 truncate">
                          {formatMoney(livePayment, currency)}
                        </span>
                        <span className="block text-[9px] font-medium text-sky-700/80 dark:text-sky-300/80 capitalize">
                          {property.paymentFrequency || 'monthly'}
                        </span>
                      </div>
                      <div className="px-2.5 py-2 rounded-lg bg-amber-50/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                          Renewal
                        </span>
                        <span className="block font-extrabold tabular-nums text-amber-950 dark:text-amber-100 mt-0.5 truncate">
                          {renewalLabel}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-1.5 bg-blue-600 rounded-full" style={{ width: `${paidPct}%` }} />
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{paidPct.toFixed(1)}% paid off</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {formatMoney(livePayment, currency)}/mo
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {properties.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">No properties added yet. Click "Add Property" to begin.</p>
              )}
            </div>
          </Card>
        </div>

        {/* Main Content */}
        <div className="lg:col-span-2 min-w-0 space-y-4">
          {activeTab === 'overview' && selectedProperty && selectedSnapshot && (
            <>
              {/* Live Month-on-Month Mortgage Status & Point-in-Time Scrubber */}
              <Card
                title="Live Mortgage Status (Month-on-Month)"
                subtitle={
                  isInspectingToday
                    ? `Current balance as of ${selectedSnapshot.asOfLabel} — ${selectedSnapshot.monthsElapsed} payment${selectedSnapshot.monthsElapsed === 1 ? '' : 's'} deducted`
                    : `Inspecting point in time: ${inspectedRow?.label || selectedSnapshot.asOfLabel} (Month #${activeInspectMonth})`
                }
                headerAction={
                  !isInspectingToday ? (
                    <button
                      onClick={() => setInspectMonthIndex(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset to Today
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                      <Calendar className="w-3.5 h-3.5" /> Live Today
                    </span>
                  )
                }
              >
                {/* Highlighted Current Interest Rate, Payment & Renewal Date Banner */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="p-3.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/45 border border-indigo-200/80 dark:border-indigo-800/70 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        Current Interest Rate
                      </p>
                      <p className="text-xl font-heading font-extrabold tabular-nums text-indigo-950 dark:text-white mt-0.5">
                        {(inspectedRow?.effectiveRate ?? selectedSnapshot.effectiveInterestRate).toFixed(2)}%
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200">
                      {selectedProperty.loanType}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/45 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        Mortgage Payment
                      </p>
                      <p className="text-xl font-heading font-extrabold tabular-nums text-sky-950 dark:text-white mt-0.5">
                        {formatMoney(inspectedRow?.payment || selectedSnapshot.currentMonthPayment || parseFloat(selectedProperty.monthlyPayment) || 0, currency, 2)}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-100 text-sky-800 dark:bg-sky-900/70 dark:text-sky-200">
                      {selectedProperty.paymentFrequency || 'monthly'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/45 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Renewal Date
                      </p>
                      <p className="text-xl font-heading font-extrabold tabular-nums text-amber-950 dark:text-white mt-0.5">
                        {formatDateSafe(selectedProperty.renewalDate, 'en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}
                      </p>
                    </div>
                    <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                  <div className="p-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white">
                    <p className="text-[11px] text-slate-300 uppercase tracking-wider">Remaining Balance</p>
                    <p className="text-xl font-heading font-bold tabular-nums mt-1">
                      {formatMoney(inspectedRow ? inspectedRow.closingBalance : selectedSnapshot.liveBalance, currency)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50">
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Principal Paid</p>
                    <p className="text-xl font-heading font-bold tabular-nums text-emerald-900 dark:text-emerald-200 mt-1">
                      {formatMoney(inspectedRow ? inspectedRow.cumulativePrincipal : selectedSnapshot.principalPaidToDate, currency)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/50">
                    <p className="text-[11px] text-red-700 dark:text-red-400 uppercase tracking-wider">Interest Paid</p>
                    <p className="text-xl font-heading font-bold tabular-nums text-red-900 dark:text-red-200 mt-1">
                      {formatMoney(inspectedRow ? inspectedRow.cumulativeInterest : selectedSnapshot.interestPaidToDate, currency)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50">
                    <p className="text-[11px] text-blue-700 dark:text-blue-400 uppercase tracking-wider">Home Equity</p>
                    <p className="text-xl font-heading font-bold tabular-nums text-blue-900 dark:text-blue-200 mt-1">
                      {formatMoney(inspectedRow ? inspectedRow.equity : selectedSnapshot.equityToday, currency)}
                    </p>
                  </div>
                </div>

                {/* Point-in-Time Slider */}
                {selectedSnapshot.schedule.length > 0 && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 mb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Check Balance at Any Month
                      </span>
                      <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {inspectedRow?.label || selectedSnapshot.asOfLabel} · Payoff: {selectedSnapshot.payoffDateLabel}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={selectedSnapshot.schedule.length}
                      value={Math.max(1, Math.min(activeInspectMonth || 1, selectedSnapshot.schedule.length))}
                      onChange={(e) => setInspectMonthIndex(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                    <div className="flex justify-between text-[11px] text-slate-400 mt-1 tabular-nums">
                      <span>{selectedSnapshot.schedule[0].label}</span>
                      <span>
                        Original: {formatMoney(selectedSnapshot.originalBalance, currency)} · Loan-to-Value (LTV):{' '}
                        {(inspectedRow ? inspectedRow.ltv : selectedSnapshot.ltvToday).toFixed(1)}%
                      </span>
                      <span>{selectedSnapshot.payoffDateLabel}</span>
                    </div>
                  </div>
                )}

                {selectedSnapshot.triggerRateWarning && (
                  <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Trigger Rate Reached:</span> At the adjusted variable rate ({selectedSnapshot.effectiveInterestRate.toFixed(2)}%), monthly interest exceeds the fixed payment. Increase your payment or switch to an adjustable payment to avoid negative amortization.
                    </div>
                  </div>
                )}

                {/* That Month's Payment Split */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Payment ({inspectedRow?.label} · {(inspectedRow?.effectiveRate ?? selectedSnapshot.effectiveInterestRate).toFixed(2)}%)
                    </span>
                    <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatMoney(inspectedRow?.payment || 0, currency, 2)}
                    </span>
                  </div>
                  <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between">
                    <span className="text-xs text-emerald-700 dark:text-emerald-300">Principal Portion</span>
                    <span className="text-sm font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                      {formatMoney(inspectedRow?.principalPaid || 0, currency, 2)}
                    </span>
                  </div>
                  <div className="p-3 bg-red-50/70 dark:bg-red-950/30 rounded-xl border border-red-100 dark:border-red-900/40 flex items-center justify-between">
                    <span className="text-xs text-red-700 dark:text-red-300">Interest Portion</span>
                    <span className="text-sm font-bold tabular-nums text-red-800 dark:text-red-200">
                      {formatMoney(inspectedRow?.interestPaid || 0, currency, 2)}
                    </span>
                  </div>
                </div>

                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { name: 'Principal Paid', value: Number((inspectedRow?.principalPaid || 0).toFixed(2)), fill: '#10B981' },
                        { name: 'Interest Paid', value: Number((inspectedRow?.interestPaid || 0).toFixed(2)), fill: '#EF4444' },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" />
                      <XAxis dataKey="name" fontSize={12} stroke="#64748B" />
                      <YAxis fontSize={12} stroke="#64748B" tickFormatter={(v) => `$${v}`} />
                      <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency, 2)} />} />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Total Home Expenses (Mortgage + Property Tax + Insurance + HOA) */}
              {(() => {
                const exp = getPropertyMonthlyExpenses(selectedProperty, rateOptions);
                const portfolioTotalMonthly = properties.reduce((sum, p) => sum + getPropertyMonthlyExpenses(p, rateOptions).totalMonthly, 0);
                const items = [
                  { label: 'Mortgage Payment (P&I)', monthly: exp.mortgage, color: 'bg-blue-500' },
                  { label: 'Property Tax', monthly: exp.propertyTax, color: 'bg-amber-500' },
                  { label: 'Home Insurance', monthly: exp.insurance, color: 'bg-emerald-500' },
                  ...(exp.hoa > 0 ? [{ label: 'Condo / HOA Fees', monthly: exp.hoa, color: 'bg-purple-500' }] : []),
                ];

                return (
                  <Card
                    title="Total Home Expenses"
                    subtitle={`${selectedProperty.name} — All-in monthly & annual carrying cost`}
                    headerAction={
                      properties.length > 1 ? (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                          All Properties: {formatMoney(portfolioTotalMonthly, currency)}/mo
                        </span>
                      ) : undefined
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                      <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white">
                        <p className="text-xs text-slate-300 font-medium uppercase tracking-wider">Total Monthly Cost</p>
                        <p className="text-2xl sm:text-3xl font-heading font-bold tabular-nums mt-1">
                          {formatMoney(exp.totalMonthly, currency, 2)}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase tracking-wider">Total Annual Cost</p>
                        <p className="text-2xl sm:text-3xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                          {formatMoney(exp.totalAnnual, currency)}
                        </p>
                      </div>
                    </div>

                    {exp.totalMonthly > 0 && (
                      <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex mb-5">
                        {items.map((item) => (
                          <div
                            key={item.label}
                            className={`${item.color} h-full`}
                            style={{ width: `${(item.monthly / exp.totalMonthly) * 100}%` }}
                            title={`${item.label}: ${formatMoney(item.monthly, currency)}/mo`}
                          />
                        ))}
                      </div>
                    )}

                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {items.map((item) => {
                        const pct = exp.totalMonthly > 0 ? (item.monthly / exp.totalMonthly) * 100 : 0;
                        return (
                          <div key={item.label} className="py-2.5 flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2.5">
                              <span className={`w-2.5 h-2.5 rounded-full ${item.color}`} />
                              <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                              <span className="text-xs text-slate-400 tabular-nums">({pct.toFixed(0)}%)</span>
                            </div>
                            <div className="text-right tabular-nums">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {formatMoney(item.monthly, currency, 2)}/mo
                              </span>
                              <span className="text-xs text-slate-400 ml-2">
                                ({formatMoney(item.monthly * 12, currency)}/yr)
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })()}

              {/* Refinance Recommendations */}
              <Card title="Recommendations">
                <div className="space-y-4">
                  {getRefinanceRecommendations(selectedProperty).map((rec, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border-l-4 overflow-hidden border border-slate-200/60 dark:border-slate-800 ${
                        rec.type === 'high_rate'
                          ? 'border-l-red-500 bg-red-50/40 dark:bg-red-950/20'
                          : rec.type === 'equity_access'
                          ? 'border-l-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                          : 'border-l-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                      }`}
                    >
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex-1">
                            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                              {rec.type === 'high_rate' ? (
                                <TrendingDown className="w-4 h-4 text-red-500" />
                              ) : rec.type === 'equity_access' ? (
                                <Building2 className="w-4 h-4 text-blue-500" />
                              ) : (
                                <DollarSign className="w-4 h-4 text-emerald-500" />
                              )}
                              {rec.title}
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{rec.description}</p>
                          </div>
                          {rec.potential > 0 && (
                            <div className="text-right shrink-0">
                              <span className="text-lg font-black tabular-nums text-slate-900 dark:text-white">
                                {formatMoney(rec.potential, currency)}
                              </span>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-tighter leading-none">
                                {rec.impactLabel}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 mb-3">
                          {rec.breakdown.map((item: any, i: number) => (
                            <div
                              key={i}
                              className="bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs"
                            >
                              <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                              <span className="font-bold tabular-nums text-slate-800 dark:text-slate-100">{item.value}</span>
                            </div>
                          ))}
                        </div>

                        <div className="bg-white/70 dark:bg-slate-900/50 rounded-lg p-3">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Action Plan</p>
                          <ul className="space-y-1.5">
                            {rec.steps.map((step: string, i: number) => (
                              <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                                <span>{step}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))}
                  {getRefinanceRecommendations(selectedProperty).length === 0 && (
                    <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">
                      Your mortgage looks well-optimized today. Keep monitoring renewal dates.
                    </p>
                  )}
                </div>
              </Card>
            </>
          )}

          {activeTab === 'analysis' && selectedProperty && selectedSnapshot && (
            <>
              {/* Corrected Balance vs Equity Progression Chart */}
              <Card title="Balance vs. Home Equity Over Time" subtitle="Accurate full-term month-on-month amortization curve">
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={getProgressionChartData(selectedProperty)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" />
                      <XAxis dataKey="label" fontSize={10} stroke="#64748B" />
                      <YAxis fontSize={10} stroke="#64748B" tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                      <Tooltip content={<ChartTooltip formatter={(v) => formatMoney(v, currency)} />} />
                      <Legend />
                      <Area type="monotone" dataKey="balance" stroke="#EF4444" fill="#EF444425" strokeWidth={2} name="Remaining Mortgage" />
                      <Area type="monotone" dataKey="equity" stroke="#10B981" fill="#10B98130" strokeWidth={2} name="Home Equity" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Loan Details */}
              <Card title="Property & Loan Details">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Property Value', value: formatMoney(selectedSnapshot.propertyValue, currency) },
                    { label: 'Original / Checkpoint', value: formatMoney(selectedSnapshot.originalBalance, currency) },
                    { label: 'Live Balance Today', value: formatMoney(selectedSnapshot.liveBalance, currency), cls: 'text-red-600 dark:text-red-400' },
                    { label: 'Balance at Renewal', value: formatMoney(selectedSnapshot.balanceAtRenewal, currency), cls: 'text-amber-600 dark:text-amber-400' },
                    { label: 'Start Date', value: formatDateSafe(selectedProperty.startDate) },
                    { label: 'Renewal Date', value: formatDateSafe(selectedProperty.renewalDate) },
                    { label: 'Remaining Term', value: `${selectedSnapshot.remainingMonths} mo (${(selectedSnapshot.remainingMonths / 12).toFixed(1)} yrs)` },
                    { label: 'Payment Frequency', value: selectedProperty.paymentFrequency },
                  ].map((d) => (
                    <div key={d.label} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{d.label}</p>
                      <p className={`text-sm font-bold tabular-nums mt-0.5 capitalize ${d.cls || 'text-slate-900 dark:text-white'}`}>{d.value}</p>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Prepayment Simulator */}
              {(() => {
                const sim = simulatePrepayment(selectedProperty, extraMonthly, annualLumpSum);
                return (
                  <Card title="Prepayment & Lump-Sum Simulator" subtitle="Canadian semi-annual fixed compounding applied">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-slate-700 dark:text-slate-200">Extra Monthly Payment</span>
                          <span className="font-bold tabular-nums text-blue-600 dark:text-blue-400">{formatMoney(extraMonthly, currency)}/mo</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2000}
                          step={50}
                          value={extraMonthly}
                          onChange={(e) => setExtraMonthly(Number(e.target.value))}
                          className="w-full accent-blue-600"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-slate-700 dark:text-slate-200">Annual Lump-Sum</span>
                          <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(annualLumpSum, currency)}/yr</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={25000}
                          step={500}
                          value={annualLumpSum}
                          onChange={(e) => setAnnualLumpSum(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-400">Current Payoff</p>
                        <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{(sim.baselineMonths / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl text-center">
                        <p className="text-xs text-blue-600 dark:text-blue-400">New Payoff</p>
                        <p className="text-lg font-bold tabular-nums text-blue-900 dark:text-blue-200">{(sim.acceleratedMonths / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl text-center">
                        <p className="text-xs text-emerald-600 dark:text-emerald-400">Time Saved</p>
                        <p className="text-lg font-bold tabular-nums text-emerald-900 dark:text-emerald-200">{(sim.monthsSaved / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl text-center">
                        <p className="text-xs text-purple-600 dark:text-purple-400">Interest Saved</p>
                        <p className="text-lg font-bold tabular-nums text-purple-900 dark:text-purple-200">{formatMoney(sim.interestSaved, currency)}</p>
                      </div>
                    </div>
                  </Card>
                );
              })()}
            </>
          )}

          {activeTab === 'schedule' && selectedProperty && selectedSnapshot && (
            <Card
              title="Month-by-Month Amortization Schedule"
              subtitle={`${selectedProperty.name} — ${selectedSnapshot.totalScheduledMonths} total monthly payments`}
              headerAction={
                <div className="flex items-center gap-2">
                  <select
                    value={scheduleYear}
                    onChange={(e) => setScheduleYear(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                  >
                    <option value="ALL">All Years</option>
                    {availableScheduleYears.map((yr) => (
                      <option key={yr} value={yr}>{yr}</option>
                    ))}
                  </select>
                  <button
                    onClick={exportScheduleCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                </div>
              }
            >
              <div className="w-full overflow-x-auto max-h-[560px] overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800">
                <table className="w-full min-w-[680px] text-left border-collapse text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-10">
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-2.5 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">Month</th>
                      <th className="py-2.5 px-2.5 font-semibold text-slate-600 dark:text-slate-300 text-right whitespace-nowrap">Rate</th>
                      <th className="py-2.5 px-2.5 font-semibold text-slate-600 dark:text-slate-300 text-right whitespace-nowrap">Opening</th>
                      <th className="py-2.5 px-2.5 font-semibold text-slate-600 dark:text-slate-300 text-right whitespace-nowrap">Payment</th>
                      <th className="py-2.5 px-2.5 font-semibold text-emerald-600 dark:text-emerald-400 text-right whitespace-nowrap">Principal</th>
                      <th className="py-2.5 px-2.5 font-semibold text-red-600 dark:text-red-400 text-right whitespace-nowrap">Interest</th>
                      <th className="py-2.5 px-2.5 font-semibold text-slate-600 dark:text-slate-300 text-right whitespace-nowrap">Ending Bal.</th>
                      <th className="py-2.5 px-2.5 font-semibold text-blue-600 dark:text-blue-400 text-right whitespace-nowrap">Equity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {filteredSchedule.map((row) => {
                      const isCurrent = row.dateISO.slice(0, 7) === currentMonthKey;
                      return (
                        <tr
                          key={row.monthIndex}
                          className={
                            isCurrent
                              ? 'bg-blue-50 dark:bg-blue-950/50 font-semibold'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }
                        >
                          <td className="py-2 px-2.5 whitespace-nowrap text-slate-800 dark:text-slate-200">
                            {row.label}
                            {isCurrent && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white uppercase font-bold">
                                Today
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-slate-600 dark:text-slate-300">{row.effectiveRate.toFixed(2)}%</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-slate-600 dark:text-slate-400">{formatMoney(row.openingBalance, currency)}</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-slate-900 dark:text-white">{formatMoney(row.payment, currency, 2)}</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-emerald-700 dark:text-emerald-400">{formatMoney(row.principalPaid, currency, 2)}</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-red-600 dark:text-red-400">{formatMoney(row.interestPaid, currency, 2)}</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right font-semibold text-slate-900 dark:text-white">{formatMoney(row.closingBalance, currency)}</td>
                          <td className="py-2 px-2.5 whitespace-nowrap text-right text-blue-700 dark:text-blue-400">{formatMoney(row.equity, currency)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {activeTab === 'forecast' && (
            <>
              <Card
                title="Bank of Canada Rate Decisions History"
                subtitle={`Official BoC Policy Rate (V39079) & Prime Rate (V80691311) — ${canadaRates.source === 'fallback_cache' ? 'Cached history' : 'Live from Bank of Canada'}`}
              >
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                      <tr className="border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3 font-semibold text-slate-600 dark:text-slate-300">Decision Date</th>
                        <th className="py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Change</th>
                        <th className="py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">BoC Policy Rate</th>
                        <th className="py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 text-right">Prime Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                      {[...canadaRates.rateChanges].reverse().map((ev, idx) => (
                        <tr key={`${ev.date}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{formatDateSafe(ev.date)}</td>
                          <td className="py-2 px-3 text-right">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                ev.changeBps > 0
                                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                  : ev.changeBps < 0
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {ev.changeBps > 0 ? `+${ev.changeBps} bps (Hike)` : ev.changeBps < 0 ? `${ev.changeBps} bps (Cut)` : 'Hold'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-white">{ev.policyRate.toFixed(2)}%</td>
                          <td className="py-2 px-3 text-right font-semibold text-blue-600 dark:text-blue-400">{ev.primeRate.toFixed(2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card title="Interest Rate Forecast" subtitle="Illustrative Bank of Canada projections">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={marketForecast}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" />
                      <XAxis dataKey="month" stroke="#64748B" fontSize={12} />
                      <YAxis domain={['auto', 'auto']} stroke="#64748B" fontSize={12} tickFormatter={(v) => `${Number(v).toFixed(1)}%`} />
                      <Tooltip content={<ChartTooltip formatter={(v) => `${v.toFixed(2)}%`} />} />
                      <Legend />
                      <Area type="monotone" dataKey="fixedRate" stroke="#3B82F6" fill="#3B82F625" name="Fixed Rate" />
                      <Area type="monotone" dataKey="variableRate" stroke="#10B981" fill="#10B98125" name="Variable Rate" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card title="Market Intelligence" subtitle="Factors affecting Canadian mortgage rates">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {geopoliticalNotes.map((item, idx) => (
                    <div key={idx} className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center flex-wrap gap-2 mb-2">
                        <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <h4 className="font-semibold text-sm text-slate-900 dark:text-white">{item.topic}</h4>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            item.impact === 'Rate Cuts Expected' || item.impact === 'Downward Pressure'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : item.impact === 'Stable'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {item.impact}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{item.note}</p>
                    </div>
                  ))}
                </div>
              </Card>

              <Card title="Key Portfolio Takeaways">
                <div className="space-y-3">
                  <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <Info className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      Canadian fixed mortgages compound semi-annually by law, which slightly lowers the effective monthly rate compared to US monthly compounding.
                    </p>
                  </div>
                  <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <Leaf className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      Switching from monthly to accelerated bi-weekly adds one extra full payment every year directly toward principal.
                    </p>
                  </div>
                  <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <BarChart3 className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      Start comparing renewal offers 120 days before maturity to secure a rate hold with no prepayment penalty.
                    </p>
                  </div>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Add/Edit Property Modal */}
      <Modal
        isOpen={showAddProperty}
        onClose={() => {
          setShowAddProperty(false);
          setEditingPropertyId(null);
        }}
        title={editingPropertyId ? 'Edit Property & Mortgage' : 'Add New Property'}
        subtitle="Provide start date & original amount for automatic month-on-month balance deduction"
        maxWidth="2xl"
        footer={
          <>
            <button
              onClick={() => {
                setShowAddProperty(false);
                setEditingPropertyId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveProperty}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700"
            >
              {editingPropertyId ? 'Save Changes' : 'Add Property'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Property Classification (Primary vs. Rental)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['primary', 'rental'] as const).map((useType) => {
                const active = (newProperty.propertyUse || 'primary') === useType;
                return (
                  <button
                    key={useType}
                    type="button"
                    onClick={() => setNewProperty({ ...newProperty, propertyUse: useType })}
                    className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {useType === 'primary' ? 'Primary Residence' : 'Rental / Investment Property'}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Property Name *</label>
            <input
              type="text"
              placeholder="Primary Residence"
              value={newProperty.name}
              onChange={(e) => setNewProperty({ ...newProperty, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Address</label>
            <input
              type="text"
              value={newProperty.address}
              onChange={(e) => setNewProperty({ ...newProperty, address: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Current Home Value</label>
            <input
              type="number"
              value={newProperty.propertyValue}
              onChange={(e) => setNewProperty({ ...newProperty, propertyValue: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Original Loan Amount</label>
            <input
              type="number"
              value={newProperty.originalAmount}
              onChange={(e) => setNewProperty({ ...newProperty, originalAmount: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Loan Start Date</label>
            <input
              type="date"
              value={newProperty.startDate}
              onChange={(e) => setNewProperty({ ...newProperty, startDate: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Amortization (Months)</label>
            <input
              type="number"
              placeholder="300 (25 yrs)"
              value={newProperty.termMonths}
              onChange={(e) => setNewProperty({ ...newProperty, termMonths: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Interest Rate (%)</label>
            <input
              type="number"
              step="0.01"
              value={newProperty.interestRate}
              onChange={(e) => setNewProperty({ ...newProperty, interestRate: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Monthly Payment (P&amp;I)</label>
              <button
                type="button"
                onClick={handleAutoCalculatePayment}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <Calculator className="w-3 h-3" /> Auto-Calc
              </button>
            </div>
            <input
              type="number"
              value={newProperty.monthlyPayment}
              onChange={(e) => setNewProperty({ ...newProperty, monthlyPayment: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Loan Type</label>
            <select
              value={newProperty.loanType}
              onChange={(e) => setNewProperty({ ...newProperty, loanType: e.target.value as any })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              <option value="fixed">Fixed Rate (Semi-Annual)</option>
              <option value="variable">Variable Rate (Tracks BoC Prime)</option>
              <option value="heloc">HELOC (Tracks BoC Prime)</option>
            </select>
          </div>
          {(newProperty.loanType === 'variable' || newProperty.loanType === 'heloc') && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Prime Spread (%) <span className="text-xs text-slate-400">e.g. -0.85 or +0.50</span>
                </label>
                <input
                  type="number"
                  step="0.05"
                  placeholder="Optional (leave blank to track BoC deltas)"
                  value={newProperty.primeSpread || ''}
                  onChange={(e) => setNewProperty({ ...newProperty, primeSpread: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Variable Payment Behavior
                </label>
                <select
                  value={newProperty.variablePaymentType || 'adjustable'}
                  onChange={(e) => setNewProperty({ ...newProperty, variablePaymentType: e.target.value as any })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                >
                  <option value="adjustable">Adjustable Payment (Changes with BoC hikes)</option>
                  <option value="static">Fixed Payment (Trigger-rate alert on hikes)</option>
                </select>
              </div>
            </>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Payment Frequency</label>
            <select
              value={newProperty.paymentFrequency}
              onChange={(e) => setNewProperty({ ...newProperty, paymentFrequency: e.target.value as any })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            >
              <option value="monthly">Monthly (12/yr)</option>
              <option value="biweekly">Bi-Weekly (26/yr)</option>
              <option value="accelerated">Accelerated Bi-Weekly (13 mo/yr)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Renewal Date</label>
            <input
              type="date"
              value={newProperty.renewalDate}
              onChange={(e) => setNewProperty({ ...newProperty, renewalDate: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Annual Property Tax ($/yr)
            </label>
            <input
              type="number"
              placeholder="4800"
              value={newProperty.propertyTaxAnnual}
              onChange={(e) => setNewProperty({ ...newProperty, propertyTaxAnnual: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Home Insurance ($/mo)
            </label>
            <input
              type="number"
              placeholder="165"
              value={newProperty.homeInsuranceMonthly}
              onChange={(e) => setNewProperty({ ...newProperty, homeInsuranceMonthly: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Condo / HOA Fee ($/mo)
            </label>
            <input
              type="number"
              placeholder="0"
              value={newProperty.hoaMonthly}
              onChange={(e) => setNewProperty({ ...newProperty, hoaMonthly: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Optional Balance Override
            </label>
            <input
              type="number"
              placeholder="Only if syncing checkpoint"
              value={newProperty.currentBalance}
              onChange={(e) => setNewProperty({ ...newProperty, currentBalance: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Balance Checkpoint Date
            </label>
            <input
              type="date"
              value={newProperty.balanceAsOfDate || ''}
              onChange={(e) => setNewProperty({ ...newProperty, balanceAsOfDate: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MortgageAnalyzer;
