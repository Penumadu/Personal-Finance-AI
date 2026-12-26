import React, { useState, useEffect } from 'react';
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, AreaChart, Area, Legend } from 'recharts';
import { DollarSign, Home, Building2, TrendingDown, Globe, Info, Leaf, BarChart3, X, Pencil } from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, MortgageItem } from '../context/FinanceContext';
import { getEffectiveMonthlyRate, calculateMortgagePayment, getPropertyMonthlyExpenses } from '../lib/financeMath';

type Property = MortgageItem;

const MortgageAnalyzer: React.FC = () => {
  const { mortgages: properties, addMortgage, updateMortgage, removeMortgage } = useFinance();
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(properties[0] || null);
  const [extraMonthly, setExtraMonthly] = useState<number>(250);
  const [annualLumpSum, setAnnualLumpSum] = useState<number>(2000);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);

  useEffect(() => {
    if (properties.length > 0 && (!selectedProperty || !properties.some((p) => p.id === selectedProperty.id))) {
      setSelectedProperty(properties[0]);
    } else if (properties.length === 0) {
      setSelectedProperty(null);
    }
  }, [properties, selectedProperty]);
  const [activeTab, setActiveTab] = useState<'overview' | 'analysis' | 'forecast'>('overview');
  const [showAddProperty, setShowAddProperty] = useState(false);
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
    paymentFrequency: 'monthly'
  });

  // Market forecast data
  const marketForecast = [
    { month: 'Q2 2026', fixedRate: 5.5, variableRate: 4.8, trend: 'stable' },
    { month: 'Q3 2026', fixedRate: 5.4, variableRate: 4.6, trend: 'dropping' },
    { month: 'Q4 2026', fixedRate: 5.3, variableRate: 4.5, trend: 'dropping' },
    { month: 'Q1 2027', fixedRate: 5.2, variableRate: 4.4, trend: 'dropping' },
    { month: 'Q2 2027', fixedRate: 5.1, variableRate: 4.3, trend: 'stable' }
  ];

  const geopoliticalNotes = [
    { topic: 'US-Canada Trade Relations', impact: 'Stable', note: 'Recent trade deals maintaining steady rates' },
    { topic: 'Bank of Canada Policy', impact: 'Rate Cuts Expected', note: 'BoC signaling 2-3 rate cuts in 2026' },
    { topic: 'Global Economic Slowdown', impact: 'Downward Pressure', note: 'Recession concerns may accelerate rate cuts' },
    { topic: 'Housing Market', impact: 'Moderate', note: 'Cooling market may push lenders to offer better deals' }
  ];

  const calculateEMI = (principal: number, rate: number, months: number, loanType: Property['loanType'] = 'fixed') => {
    return calculateMortgagePayment(principal, rate, months, loanType);
  };

  const getAmortizationData = (property: Property) => {
    const data = [];
    let balance = parseFloat(property.currentBalance) || 0;
    const monthlyRate = getEffectiveMonthlyRate(parseFloat(property.interestRate) || 0, property.loanType);
    const payment = parseFloat(property.monthlyPayment) || 0;
    const totalMonths = parseInt(property.termMonths) || 300;
    
    for (let i = 0; i <= Math.min(60, totalMonths); i += 6) {
      if (i === 0) {
        data.push({ month: 'Start', principal: Math.round(balance), interest: 0, balance: Math.round(balance) });
        continue;
      }
      
      let yearlyPrincipal = 0;
      let yearlyInterest = 0;
      
      for (let m = 0; m < 6; m++) {
        if (balance <= 0) break;
        const interest = balance * monthlyRate;
        const actualPayment = Math.min(payment, balance + interest);
        const principalPaid = Math.max(0, actualPayment - interest);
        yearlyInterest += interest;
        yearlyPrincipal += principalPaid;
        balance = Math.max(0, balance - principalPaid);
      }
      
      data.push({
        month: `Month ${i}`,
        principal: Math.round(yearlyPrincipal),
        interest: Math.round(yearlyInterest),
        balance: Math.round(balance)
      });
    }
    return data;
  };

  const getEMIBreakdown = (property: Property) => {
    const principal = parseFloat(property.currentBalance) || 0;
    const rate = parseFloat(property.interestRate) || 0;
    const monthlyRate = getEffectiveMonthlyRate(rate, property.loanType);
    const termMonths = parseInt(property.termMonths) || 300;
    const emi = calculateEMI(principal, rate, termMonths, property.loanType);
    const firstMonthInterest = principal * monthlyRate;
    const firstMonthPrincipal = Math.max(0, emi - firstMonthInterest);
    
    return {
      emi: emi.toFixed(2),
      principal: firstMonthPrincipal.toFixed(2),
      interest: firstMonthInterest.toFixed(2),
      totalInterest: Math.max(0, emi * termMonths - principal).toFixed(2),
      totalPayment: (emi * termMonths).toFixed(2)
    };
  };

  const simulatePrepayment = (property: Property, extraMo: number, lumpSumYr: number) => {
    const startBal = parseFloat(property.currentBalance) || 0;
    const monthlyRate = getEffectiveMonthlyRate(parseFloat(property.interestRate) || 0, property.loanType);
    const basePayment = parseFloat(property.monthlyPayment) || calculateEMI(startBal, parseFloat(property.interestRate) || 0, parseInt(property.termMonths) || 300, property.loanType);

    const runSim = (extra: number, lump: number) => {
      let bal = startBal;
      let months = 0;
      let interestPaid = 0;
      while (bal > 0.01 && months < 480) {
        months++;
        const interest = bal * monthlyRate;
        interestPaid += interest;
        let pay = basePayment + extra + (months % 12 === 0 ? lump : 0);
        pay = Math.min(pay, bal + interest);
        bal = Math.max(0, bal + interest - pay);
      }
      return { months, interestPaid: Math.round(interestPaid) };
    };

    const baseline = runSim(0, 0);
    const accelerated = runSim(extraMo, lumpSumYr);
    return {
      baselineMonths: baseline.months,
      acceleratedMonths: accelerated.months,
      monthsSaved: Math.max(0, baseline.months - accelerated.months),
      interestSaved: Math.max(0, baseline.interestPaid - accelerated.interestPaid),
    };
  };

  const getRefinanceRecommendations = (property: Property) => {
    const recommendations: any[] = [];
    const currentRate = parseFloat(property.interestRate);
    const balance = parseFloat(property.currentBalance);
    const marketRate = 4.85; // Current demo market rate
    const renewalDate = new Date(property.renewalDate);
    const monthsToRenewal = Math.max(0, Math.round((renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30)));

    // 1. Refinance Recommendation
    if (currentRate > marketRate + 0.5) {
      const monthlySavings = (balance * (currentRate - marketRate) / 100) / 12;
      const yearlySavings = monthlySavings * 12;
      const totalInterestSaved = monthlySavings * 60; // Estimate over a 5-year term
      const estClosingCosts = 2500;

      if (monthsToRenewal >= 6) {
        const estimatedPenalty = Math.round(balance * 0.03);
        const breakEvenMonths = Math.ceil((estClosingCosts + estimatedPenalty) / monthlySavings);

        recommendations.push({
          type: 'high_rate',
          title: 'Refinance Opportunity',
          description: `Your rate of ${currentRate}% is significantly above market (~${marketRate}%). Refinancing now could lock in lower payments for the next 5 years.`,
          potential: Math.round(monthlySavings).toString(),
          impactLabel: 'per month',
          steps: [
            'Request a payout statement to confirm your exact prepayment penalty.',
            `Shop rates at RateHub.ca or Nesto — target ~${marketRate}% for a 5-year fixed.`,
            `Verify break-even: With a ~$${estimatedPenalty.toLocaleString()} penalty, you need ~${breakEvenMonths} months to start saving.`,
            'Ask for a "blend-and-extend" to potentially avoid the full penalty.'
          ],
          breakdown: [
            { label: 'Monthly Savings', value: `$${Math.round(monthlySavings).toLocaleString()}` },
            { label: 'Yearly Savings', value: `$${Math.round(yearlySavings).toLocaleString()}` },
            { label: 'Est. Penalty', value: `$${estimatedPenalty.toLocaleString()}` },
            { label: 'Break-Even', value: `${breakEvenMonths} months` }
          ]
        });
      } else {
        recommendations.push({
          type: 'high_rate',
          title: 'Immediate Renewal Strategy',
          description: `Your mortgage renews in ${monthsToRenewal} months. This is the perfect time to switch lenders for a better rate with ZERO penalty.`,
          potential: Math.round(monthlySavings).toString(),
          impactLabel: 'per month',
          steps: [
            'Do not sign your bank\'s auto-renewal notice — it\'s rarely the best rate.',
            'Get a rate hold today (lenders allow this 120 days before renewal).',
            'Compare your bank\'s offer against a mortgage broker or digital lender (Nesto).',
            'Target a rate below 4.9% for a 5-year fixed term.'
          ],
          breakdown: [
            { label: 'Months to Renewal', value: `${monthsToRenewal}` },
            { label: 'Monthly Savings', value: `$${Math.round(monthlySavings).toLocaleString()}` },
            { label: 'Prepayment Penalty', value: '$0 (at renewal)' },
            { label: '5-Year Savings', value: `$${Math.round(totalInterestSaved).toLocaleString()}` }
          ]
        });
      }
    }

    // 2. Accelerated Payments
    if (property.paymentFrequency === 'monthly') {
      recommendations.push({
        type: 'accelerate',
        title: 'Switch to Accelerated Bi-Weekly',
        description: 'By paying half your monthly amount every two weeks, you make one extra monthly payment per year, shaving years off your mortgage.',
        potential: '45000',
        impactLabel: 'interest saved',
        steps: [
          'Contact your lender to change your payment frequency.',
          'Align the new payment dates with your bi-weekly paycheques.',
          'Ensure your budget can handle the slight increase in annual total paid.'
        ],
        breakdown: [
          { label: 'Extra Payment/Year', value: '1 Full Payment' },
          { label: 'Time Saved', value: '~4.2 Years' },
          { label: 'Total Interest Saved', value: '~$45,000+' }
        ]
      });
    }

    // 3. Equity / HELOC
    const ltv = (balance / parseFloat(property.propertyValue)) * 100;
    if (ltv < 65) {
      const availableEquity = Math.round(parseFloat(property.propertyValue) * 0.8 - balance);
      recommendations.push({
        type: 'equity_access',
        title: 'Strategic Equity Access',
        description: `You have over ${Math.round(100 - ltv)}% equity. You could access up to $${availableEquity.toLocaleString()} for investments or home improvements.`,
        potential: availableEquity.toString(),
        impactLabel: 'available',
        steps: [
          'Apply for a HELOC (Home Equity Line of Credit) while interest rates are stabilizing.',
          'Use funds only for value-adding renovations or high-return investments.',
          'Keep the HELOC at $0 balance if not needed — it serves as a great emergency backup.'
        ],
        breakdown: [
          { label: 'LTV Ratio', value: `${ltv.toFixed(1)}%` },
          { label: 'Available Equity', value: `$${availableEquity.toLocaleString()}` },
          { label: 'Typical HELOC Rate', value: 'Prime + 0.5%' }
        ]
      });
    }

    return recommendations;
  };

  const openAddProperty = () => {
    setEditingPropertyId(null);
    setNewProperty({
      name: '', address: '', propertyValue: '', currentBalance: '',
      interestRate: '', monthlyPayment: '', propertyTaxAnnual: '', homeInsuranceMonthly: '', hoaMonthly: '', originalAmount: '',
      startDate: '', termMonths: '300', loanType: 'fixed',
      renewalDate: '', paymentFrequency: 'monthly'
    });
    setShowAddProperty(true);
  };

  const openEditProperty = (property: Property, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingPropertyId(property.id);
    setNewProperty({ ...property });
    setShowAddProperty(true);
  };

  const handleAddProperty = async () => {
    if (!newProperty.name || !newProperty.currentBalance) return;
    const today = new Date().toISOString().split('T')[0];
    const defaultRenewal = new Date(Date.now() + 365 * 5 * 86400000).toISOString().split('T')[0];
    const payload: Omit<Property, 'id'> = {
      name: newProperty.name,
      address: newProperty.address || 'Address not specified',
      propertyValue: newProperty.propertyValue || newProperty.currentBalance,
      currentBalance: newProperty.currentBalance,
      interestRate: newProperty.interestRate || '5.0',
      monthlyPayment: newProperty.monthlyPayment || '2500',
      propertyTaxAnnual: newProperty.propertyTaxAnnual || '0',
      homeInsuranceMonthly: newProperty.homeInsuranceMonthly || '0',
      hoaMonthly: newProperty.hoaMonthly || '0',
      originalAmount: newProperty.originalAmount || newProperty.currentBalance,
      startDate: newProperty.startDate || today,
      termMonths: newProperty.termMonths || '300',
      loanType: newProperty.loanType || 'fixed',
      renewalDate: newProperty.renewalDate || defaultRenewal,
      paymentFrequency: newProperty.paymentFrequency || 'monthly',
    };

    try {
      if (editingPropertyId) {
        await updateMortgage(editingPropertyId, payload);
        if (selectedProperty?.id === editingPropertyId) {
          setSelectedProperty({ ...payload, id: editingPropertyId });
        }
      } else {
        const created = await addMortgage(payload);
        setSelectedProperty(created);
      }
      setEditingPropertyId(null);
      setShowAddProperty(false);
      setNewProperty({
        name: '', address: '', propertyValue: '', currentBalance: '',
        interestRate: '', monthlyPayment: '', propertyTaxAnnual: '', homeInsuranceMonthly: '', hoaMonthly: '', originalAmount: '',
        startDate: '', termMonths: '300', loanType: 'fixed',
        renewalDate: '', paymentFrequency: 'monthly'
      });
    } catch (error) {
      console.error("Error saving property: ", error);
      alert("Failed to save property.");
    }
  };

  const removeProperty = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this property?')) return;
    try {
      await removeMortgage(id);
    } catch (error) {
      console.error("Error removing property: ", error);
    }
  };

  const totalPortfolioValue = properties.reduce((sum, p) => sum + (parseFloat(p.propertyValue) || 0), 0);
  const totalMortgageBalance = properties.reduce((sum, p) => sum + (parseFloat(p.currentBalance) || 0), 0);
  const totalEquity = totalPortfolioValue - totalMortgageBalance;
  const weightedAvgRate = totalMortgageBalance > 0
    ? properties.reduce((sum, p) => sum + (parseFloat(p.interestRate) || 0) * (parseFloat(p.currentBalance) || 0), 0) / totalMortgageBalance
    : 0;

  const emiBreakdown = selectedProperty ? getEMIBreakdown(selectedProperty) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mortgage Analyzer"
        subtitle="Canadian Real Estate Portfolio & Refinance Intelligence"
        icon={Building2}
        accent="blue"
        actions={
          <button
            onClick={openAddProperty}
            className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 text-white text-sm rounded-xl font-semibold hover:bg-blue-700 transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            Add Property
          </button>
        }
      />

      {/* Portfolio Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {[
          { label: 'Portfolio Value', value: `$${totalPortfolioValue.toLocaleString()}`, color: 'text-slate-900 dark:text-white' },
          { label: 'Total Mortgage', value: `$${totalMortgageBalance.toLocaleString()}`, color: 'text-red-600 dark:text-red-400' },
          { label: 'Total Equity', value: `$${totalEquity.toLocaleString()}`, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Avg. Rate', value: `${weightedAvgRate.toFixed(2)}%`, color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Properties', value: `${properties.length}`, color: 'text-slate-900 dark:text-white' },
        ].map((stat) => (
          <Card key={stat.label}>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{stat.label}</p>
            <p className={`text-lg sm:text-xl font-heading font-bold mt-1 ${stat.color}`}>{stat.value}</p>
          </Card>
        ))}
      </div>

      {/* Property Tabs */}
      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'analysis', label: 'EMI & Prepayment' },
          { id: 'forecast', label: 'Market Forecast' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Properties List */}
        <div className="space-y-4">
          <Card title="Your Properties">
            <div className="space-y-3">
              {properties.map((property) => (
                <div
                  key={property.id}
                  onClick={() => setSelectedProperty(property)}
                  className={`relative group p-4 rounded-lg border cursor-pointer transition-all ${
                    selectedProperty?.id === property.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => openEditProperty(property, e)}
                      className="p-1 text-slate-400 hover:text-blue-600 rounded-lg"
                      title="Edit property"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button 
                      onClick={(e) => removeProperty(property.id, e)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded-lg"
                      title="Delete property"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-semibold text-gray-900">{property.name}</h4>
                      <p className="text-xs text-gray-500 mt-1">{property.address}</p>
                    </div>
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      property.loanType === 'fixed' ? 'bg-blue-100 text-blue-700' :
                      property.loanType === 'variable' ? 'bg-green-100 text-green-700' :
                      'bg-purple-100 text-purple-700'
                    }`}>
                      {property.loanType.toUpperCase()}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <span className="text-gray-500">Balance:</span>
                      <span className="ml-1 font-medium">${parseFloat(property.currentBalance).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Rate:</span>
                      <span className="ml-1 font-medium">{property.interestRate}%</span>
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-gray-500">
                    Renewal: {new Date(property.renewalDate).toLocaleDateString('en-CA', { year: 'numeric', month: 'short' })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Main Content */}
        <div className="lg:col-span-2 space-y-4">
          {activeTab === 'overview' && selectedProperty && (
            <>
              {/* Total Home Expenses (Mortgage + Property Tax + Insurance + HOA) */}
              {(() => {
                const exp = getPropertyMonthlyExpenses(selectedProperty);
                const portfolioTotalMonthly = properties.reduce((sum, p) => sum + getPropertyMonthlyExpenses(p).totalMonthly, 0);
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
                          All Properties: ${Math.round(portfolioTotalMonthly).toLocaleString()}/mo
                        </span>
                      ) : undefined
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                      <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white">
                        <p className="text-xs text-slate-300 font-medium uppercase tracking-wider">Total Monthly Cost</p>
                        <p className="text-2xl sm:text-3xl font-heading font-bold tabular-nums mt-1">
                          ${exp.totalMonthly.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase tracking-wider">Total Annual Cost</p>
                        <p className="text-2xl sm:text-3xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                          ${Math.round(exp.totalAnnual).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {/* Stacked Proportion Bar */}
                    {exp.totalMonthly > 0 && (
                      <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex mb-5">
                        {items.map((item) => (
                          <div
                            key={item.label}
                            className={`${item.color} h-full`}
                            style={{ width: `${(item.monthly / exp.totalMonthly) * 100}%` }}
                            title={`${item.label}: $${item.monthly.toFixed(0)}/mo`}
                          />
                        ))}
                      </div>
                    )}

                    {/* Itemized Breakdown */}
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
                                ${item.monthly.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo
                              </span>
                              <span className="text-xs text-slate-400 ml-2">
                                (${Math.round(item.monthly * 12).toLocaleString()}/yr)
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })()}

              {/* EMI Breakdown */}
              <Card title="Monthly EMI Breakdown" subtitle={selectedProperty.name}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                  <div className="text-center p-4 bg-blue-50 rounded-lg">
                    <p className="text-sm text-blue-600 font-medium">Monthly EMI</p>
                    <p className="text-2xl font-bold text-blue-900">${emiBreakdown?.emi}</p>
                  </div>
                  <div className="text-center p-4 bg-green-50 rounded-lg">
                    <p className="text-sm text-green-600 font-medium">Principal</p>
                    <p className="text-2xl font-bold text-green-900">${emiBreakdown?.principal}</p>
                  </div>
                  <div className="text-center p-4 bg-red-50 rounded-lg">
                    <p className="text-sm text-red-600 font-medium">Interest</p>
                    <p className="text-2xl font-bold text-red-900">${emiBreakdown?.interest}</p>
                  </div>
                  <div className="text-center p-4 bg-purple-50 rounded-lg">
                    <p className="text-sm text-purple-600 font-medium">Total Interest</p>
                    <p className="text-2xl font-bold text-purple-900">${parseInt(emiBreakdown?.totalInterest || '0').toLocaleString()}</p>
                  </div>
                </div>
                
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={[
                      { name: 'Principal', value: parseFloat(emiBreakdown?.principal || '0'), fill: '#10B981' },
                      { name: 'Interest', value: parseFloat(emiBreakdown?.interest || '0'), fill: '#EF4444' }
                    ]}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis tickFormatter={(v) => `$${v}`} />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Refinance Recommendations */}
              <Card title="Recommendations">
                <div className="space-y-4">
                  {getRefinanceRecommendations(selectedProperty).map((rec, idx) => (
                    <div key={idx} className={`rounded-xl border-l-4 overflow-hidden shadow-sm ${
                      rec.type === 'high_rate' ? 'border-l-red-500 bg-red-50/30' :
                      rec.type === 'variable_benefit' ? 'border-l-green-500 bg-green-50/30' :
                      rec.type === 'equity_access' ? 'border-l-blue-500 bg-blue-50/30' :
                      'border-l-emerald-500 bg-emerald-50/30'
                    }`}>
                      <div className="p-4">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex-1">
                            <h4 className="font-bold text-gray-900 flex items-center gap-2">
                              {rec.type === 'high_rate' ? <TrendingDown className="w-4 h-4 text-red-500" /> : 
                               rec.type === 'equity_access' ? <Building2 className="w-4 h-4 text-blue-500" /> :
                               <DollarSign className="w-4 h-4 text-emerald-500" />}
                              {rec.title}
                            </h4>
                            <p className="text-xs text-gray-600 mt-1 leading-relaxed">{rec.description}</p>
                          </div>
                          {rec.potential !== '0' && (
                            <div className="text-right">
                              <span className="text-lg font-black text-gray-900">${parseInt(rec.potential).toLocaleString()}</span>
                              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-tighter leading-none">{rec.impactLabel}</p>
                            </div>
                          )}
                        </div>

                        {/* Financial Breakdown */}
                        <div className="grid grid-cols-2 gap-2 mb-4">
                          {rec.breakdown.map((item: any, i: number) => (
                            <div key={i} className="bg-white/50 px-3 py-1.5 rounded-lg border border-white/50 flex justify-between items-center">
                              <span className="text-[10px] text-gray-500 font-medium">{item.label}</span>
                              <span className="text-xs font-bold text-gray-800">{item.value}</span>
                            </div>
                          ))}
                        </div>

                        {/* Action Plan */}
                        <div className="bg-white/60 rounded-lg p-3">
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Step-by-Step Action Plan</p>
                          <ul className="space-y-2">
                            {rec.steps.map((step: string, i: number) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="mt-1 w-1.5 h-1.5 rounded-full bg-gray-300 shrink-0" />
                                <span className="text-xs text-gray-700 leading-tight">{step}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          )}

          {activeTab === 'analysis' && selectedProperty && (
            <>
              {/* Amortization Chart */}
              <Card title="Mortgage Progression" subtitle="Principal vs Interest over time">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={getAmortizationData(selectedProperty)}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" fontSize={10} />
                      <YAxis fontSize={10} tickFormatter={(v) => `$${v/1000}k`} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend />
                      <Area type="monotone" dataKey="principal" stackId="1" stroke="#10B981" fill="#D1FAE5" name="Principal Paid" />
                      <Area type="monotone" dataKey="interest" stackId="1" stroke="#EF4444" fill="#FEE2E2" name="Interest Paid" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Property Details */}
              <Card title="Property Details">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <p className="text-sm text-gray-500">Property Value</p>
                    <p className="text-lg font-semibold">${parseFloat(selectedProperty.propertyValue).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Original Amount</p>
                    <p className="text-lg font-semibold">${parseFloat(selectedProperty.originalAmount).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Start Date</p>
                    <p className="text-lg font-semibold">{new Date(selectedProperty.startDate).toLocaleDateString('en-CA')}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Renewal Date</p>
                    <p className="text-lg font-semibold text-orange-600">{new Date(selectedProperty.renewalDate).toLocaleDateString('en-CA')}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">LTV</p>
                    <p className="text-lg font-semibold">{((parseFloat(selectedProperty.currentBalance) / parseFloat(selectedProperty.propertyValue)) * 100).toFixed(1)}%</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Equity</p>
                    <p className="text-lg font-semibold text-green-600">${(parseFloat(selectedProperty.propertyValue) - parseFloat(selectedProperty.currentBalance)).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Payment</p>
                    <p className="text-lg font-semibold">${parseFloat(selectedProperty.monthlyPayment).toLocaleString()}/{selectedProperty.paymentFrequency}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Remaining Term</p>
                    <p className="text-lg font-semibold">{selectedProperty.termMonths} months</p>
                  </div>
                </div>
              </Card>

              {/* Prepayment & Extra Payment Simulator */}
              {(() => {
                const sim = simulatePrepayment(selectedProperty, extraMonthly, annualLumpSum);
                return (
                  <Card title="Prepayment & Lump-Sum Simulator" subtitle="Canadian semi-annual fixed compounding applied">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-gray-700">Extra Monthly Payment</span>
                          <span className="font-bold text-blue-600">${extraMonthly}/mo</span>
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
                          <span className="font-medium text-gray-700">Annual Lump-Sum</span>
                          <span className="font-bold text-emerald-600">${annualLumpSum.toLocaleString()}/yr</span>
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
                      <div className="p-3 bg-gray-50 rounded-lg text-center">
                        <p className="text-xs text-gray-500">Current Payoff</p>
                        <p className="text-lg font-bold text-gray-900">{(sim.baselineMonths / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-blue-50 rounded-lg text-center">
                        <p className="text-xs text-blue-600">New Payoff</p>
                        <p className="text-lg font-bold text-blue-900">{(sim.acceleratedMonths / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-emerald-50 rounded-lg text-center">
                        <p className="text-xs text-emerald-600">Time Saved</p>
                        <p className="text-lg font-bold text-emerald-900">{(sim.monthsSaved / 12).toFixed(1)} yrs</p>
                      </div>
                      <div className="p-3 bg-purple-50 rounded-lg text-center">
                        <p className="text-xs text-purple-600">Interest Saved</p>
                        <p className="text-lg font-bold text-purple-900">${sim.interestSaved.toLocaleString()}</p>
                      </div>
                    </div>
                  </Card>
                );
              })()}
            </>
          )}

          {activeTab === 'forecast' && (
            <>
              {/* Market Forecast Chart */}
              <Card title="Interest Rate Forecast" subtitle="Bank of Canada projections">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={marketForecast}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" />
                      <YAxis domain={[4, 6]} tickFormatter={(v) => `${v}%`} />
                      <Tooltip formatter={(value) => `${Number(value).toFixed(2)}%`} />
                      <Legend />
                      <Area type="monotone" dataKey="fixedRate" stroke="#3B82F6" fill="#DBEAFE" name="Fixed Rate" />
                      <Area type="monotone" dataKey="variableRate" stroke="#10B981" fill="#D1FAE5" name="Variable Rate" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Geopolitical Context */}
              <Card title="Market Intelligence" subtitle="Factors affecting Canadian mortgage rates">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {geopoliticalNotes.map((item, idx) => (
                    <div key={idx} className="p-4 bg-gray-50 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <Globe className="w-4 h-4 text-blue-600" />
                        <h4 className="font-semibold text-gray-900">{item.topic}</h4>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          item.impact === 'Rate Cuts Expected' || item.impact === 'Downward Pressure' ? 'bg-green-100 text-green-700' :
                          item.impact === 'Stable' ? 'bg-blue-100 text-blue-700' :
                          'bg-yellow-100 text-yellow-700'
                        }`}>
                          {item.impact}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600">{item.note}</p>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Key Insights */}
              <Card title="Key Insights for Your Portfolio" className="bg-gradient-to-br from-indigo-50 to-purple-50">
                <div className="space-y-3">
                  <div className="flex items-start gap-3 p-3 bg-white rounded-lg">
                    <Info className="w-5 h-5 text-indigo-600 mt-0.5" />
                    <p className="text-sm text-gray-700">Variable rates are currently 0.7% lower than fixed rates. Consider variable if you have stable income and can handle rate fluctuations.</p>
                  </div>
                  <div className="flex items-start gap-3 p-3 bg-white rounded-lg">
                    <Leaf className="w-5 h-5 text-green-600 mt-0.5" />
                    <p className="text-sm text-gray-700">Bank of Canada is signaling rate cuts through 2026. If you have a variable rate, you may see automatic decreases in your payments.</p>
                  </div>
                  <div className="flex items-start gap-3 p-3 bg-white rounded-lg">
                    <BarChart3 className="w-5 h-5 text-orange-600 mt-0.5" />
                    <p className="text-sm text-gray-700">Consider locking in your renewal 120 days before expiry to secure current rates. Many lenders offer rate holds.</p>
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
        onClose={() => { setShowAddProperty(false); setEditingPropertyId(null); }}
        title={editingPropertyId ? 'Edit Property' : 'Add New Property'}
        subtitle="Add or update a mortgage or HELOC in your real estate portfolio"
        maxWidth="2xl"
        footer={
          <>
            <button onClick={() => { setShowAddProperty(false); setEditingPropertyId(null); }} className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
            <button onClick={handleAddProperty} className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700">{editingPropertyId ? 'Save Changes' : 'Add Property'}</button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Property Name</label>
            <input type="text" value={newProperty.name} onChange={(e) => setNewProperty({...newProperty, name: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Address</label>
            <input type="text" value={newProperty.address} onChange={(e) => setNewProperty({...newProperty, address: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Property Value ($)</label>
            <input type="number" value={newProperty.propertyValue} onChange={(e) => setNewProperty({...newProperty, propertyValue: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Current Balance ($)</label>
            <input type="number" value={newProperty.currentBalance} onChange={(e) => setNewProperty({...newProperty, currentBalance: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Interest Rate (%)</label>
            <input type="number" step="0.01" value={newProperty.interestRate} onChange={(e) => setNewProperty({...newProperty, interestRate: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Monthly Payment ($)</label>
            <input type="number" value={newProperty.monthlyPayment} onChange={(e) => setNewProperty({...newProperty, monthlyPayment: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Annual Property Tax ($/yr)</label>
            <input type="number" placeholder="e.g. 4800" value={newProperty.propertyTaxAnnual} onChange={(e) => setNewProperty({...newProperty, propertyTaxAnnual: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Home Insurance ($/mo)</label>
            <input type="number" placeholder="e.g. 165" value={newProperty.homeInsuranceMonthly} onChange={(e) => setNewProperty({...newProperty, homeInsuranceMonthly: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Condo / HOA Fee ($/mo)</label>
            <input type="number" placeholder="0" value={newProperty.hoaMonthly} onChange={(e) => setNewProperty({...newProperty, hoaMonthly: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Loan Type</label>
            <select value={newProperty.loanType} onChange={(e) => setNewProperty({...newProperty, loanType: e.target.value as any})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none">
              <option value="fixed">Fixed Rate</option>
              <option value="variable">Variable Rate</option>
              <option value="heloc">HELOC</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Renewal Date</label>
            <input type="date" value={newProperty.renewalDate} onChange={(e) => setNewProperty({...newProperty, renewalDate: e.target.value})} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none" />
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MortgageAnalyzer;
