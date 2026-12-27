import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
} from 'recharts';
import {
  TrendingUp,
  DollarSign,
  Plus,
  Trash2,
  Building2,
  Briefcase,
  Wallet,
  PiggyBank,
  Target,
  PieChart as PieChartIcon,
  ArrowUpRight,
  ArrowDownRight,
  Shield,
  Calendar,
  Pencil,
  RefreshCw,
  Layers,
  X,
  AlertTriangle,
} from 'lucide-react';
import Card from './ui/Card';
import { PageHeader, SegmentedTabs } from './ui/PageHeader';
import { Modal } from './ui/Modal';
import { ChartTooltip } from './ui/ChartTooltip';
import { useFinance, InvestmentItem, StockHolding } from '../context/FinanceContext';
import { formatMoney } from '../lib/financeMath';
import {
  fetchYahooQuotes,
  searchYahooTickers,
  YahooTickerSearchItem,
  getHoldingFxFactor,
  computeAccountValueWithHoldings,
  computeHoldingsMarketValue,
  shouldAutoSyncStocks,
  markStocksSyncedToday,
  getLastStocksSyncTime,
} from '../lib/yahooFinance';

type Investment = InvestmentItem;

const POPULAR_TICKERS = ['VFV.TO', 'XEQT.TO', 'XIU.TO', 'SHOP.TO', 'RY.TO', 'AAPL', 'MSFT', 'NVDA'];

const InvestmentsTracker: React.FC = () => {
  const {
    investments,
    income,
    addInvestment,
    updateInvestment,
    removeInvestment,
    preferences,
    updatePreferences,
  } = useFinance();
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
    last_updated: new Date().toISOString().split('T')[0],
  });
  const [activeTab, setActiveTab] = useState<'overview' | 'holdings' | 'breakdown' | 'performance' | 'projection'>('overview');
  const [monthlyContribution, setMonthlyContribution] = useState(1000);
  const [horizonYears, setHorizonYears] = useState(20);

  // Stock Holdings & Yahoo Finance Sync State
  const [managingAccountId, setManagingAccountId] = useState<string | null>(null);
  const [editingHoldingId, setEditingHoldingId] = useState<string | null>(null);
  const [stockForm, setStockForm] = useState({
    symbol: '',
    shares: '',
    avgCost: '',
  });
  const [cashBalanceDraft, setCashBalanceDraft] = useState('0');
  const [syncingStocks, setSyncingStocks] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncTs, setLastSyncTs] = useState<string | null>(() => getLastStocksSyncTime());
  const [tickerResults, setTickerResults] = useState<YahooTickerSearchItem[]>([]);
  const [editingRoomKey, setEditingRoomKey] = useState<'tfsa' | 'rrsp' | 'resp' | null>(null);
  const [roomDraft, setRoomDraft] = useState('');
  const autoSyncedRef = useRef(false);

  useEffect(() => {
    const q = stockForm.symbol.trim();
    if (q.length < 2 || editingHoldingId) {
      setTickerResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchYahooTickers(q).then((items) => setTickerResults(items.slice(0, 6)));
    }, 260);
    return () => clearTimeout(timer);
  }, [stockForm.symbol, editingHoldingId]);

  const managingAccount = useMemo(
    () => investments.find((i) => i.id === managingAccountId) || null,
    [investments, managingAccountId]
  );

  // Flatten all stock holdings across all accounts for portfolio-wide tracking
  const allHoldings = useMemo(
    () =>
      investments.flatMap((inv) =>
        (inv.holdings || []).map((h) => ({
          holding: h,
          account: inv,
        }))
      ),
    [investments]
  );

  const totalStockValue = useMemo(
    () =>
      allHoldings.reduce((s, { holding }) => {
        const fx = getHoldingFxFactor(holding, currency);
        return s + holding.shares * (holding.lastPrice ?? holding.avgCost ?? 0) * fx;
      }, 0),
    [allHoldings, currency]
  );

  const totalStockCostBasis = useMemo(
    () =>
      allHoldings.reduce((s, { holding }) => {
        const fx = getHoldingFxFactor(holding, currency);
        return s + holding.shares * (holding.avgCost ?? holding.lastPrice ?? 0) * fx;
      }, 0),
    [allHoldings, currency]
  );

  const totalStockDayChange = useMemo(
    () =>
      allHoldings.reduce((s, { holding }) => {
        if (holding.lastPrice === undefined || holding.previousClose === undefined) return s;
        const fx = getHoldingFxFactor(holding, currency);
        return s + holding.shares * (holding.lastPrice - holding.previousClose) * fx;
      }, 0),
    [allHoldings, currency]
  );

  const syncAllStocksWithYahoo = useCallback(
    async (silent = false) => {
      const symbols = Array.from(
        new Set(
          investments
            .flatMap((inv) => inv.holdings || [])
            .map((h) => h.symbol.trim().toUpperCase())
            .filter(Boolean)
        )
      );
      if (symbols.length === 0) return;

      setSyncingStocks(true);
      if (!silent) setSyncError(null);
      try {
        const res = await fetchYahooQuotes(symbols, currency);
        const nowIso = res.fetchedAt || new Date().toISOString();
        const fxMap = res.fxRatesToTarget || { [currency]: 1 };

        for (const inv of investments) {
          if (!inv.holdings || inv.holdings.length === 0) continue;
          let changed = false;
          const nextHoldings: StockHolding[] = inv.holdings.map((h) => {
            const q = res.quotes[h.symbol.trim().toUpperCase()];
            if (!q) return h;
            changed = true;
            const quoteCcy = (q.currency || currency).toUpperCase();
            const fx = fxMap[quoteCcy] ?? 1;
            return {
              ...h,
              symbol: q.symbol,
              name: q.name || h.name,
              lastPrice: q.price,
              previousClose: q.previousClose,
              dayChangePercent: q.dayChangePercent,
              currency: quoteCcy,
              fxToPortfolio: fx,
              lastSyncedAt: nowIso,
            };
          });

          if (changed) {
            const nextVal = computeAccountValueWithHoldings(
              nextHoldings,
              inv.cash_balance || '0',
              currency
            );
            const { id: _id, ...rest } = inv;
            await updateInvestment(inv.id, {
              ...rest,
              holdings: nextHoldings,
              value: String(nextVal),
              last_updated: nowIso.split('T')[0],
            });
          }
        }

        const errKeys = Object.keys(res.errors || {});
        if (errKeys.length > 0 && !silent) {
          setSyncError(`Some tickers could not be updated: ${errKeys.join(', ')}`);
        } else {
          setSyncError(null);
        }
        markStocksSyncedToday(nowIso);
        setLastSyncTs(nowIso);
      } catch (err: any) {
        if (!silent) {
          setSyncError(err?.message || 'Unable to reach Yahoo Finance quote service.');
        }
      } finally {
        setSyncingStocks(false);
      }
    },
    [investments, updateInvestment, currency]
  );

  // Daily auto-sync when Investments page opens and holdings haven't synced today
  useEffect(() => {
    if (autoSyncedRef.current) return;
    if (allHoldings.length === 0) return;
    if (shouldAutoSyncStocks()) {
      autoSyncedRef.current = true;
      void syncAllStocksWithYahoo(true);
    }
  }, [allHoldings.length, syncAllStocksWithYahoo]);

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
      savings: '#22C55E',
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
      savings: DollarSign,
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
      savings: 'Savings',
    };
    return names[type] || type;
  };

  const totalValue = investments.reduce((sum, inv) => sum + (parseFloat(inv.value) || 0), 0);
  const weightedReturn =
    totalValue > 0
      ? investments.reduce(
          (sum, inv) => sum + (parseFloat(inv.return_rate) || 0) * (parseFloat(inv.value) || 0),
          0
        ) / totalValue
      : 0;
  const totalYTD = investments.reduce(
    (sum, inv) => sum + ((parseFloat(inv.value) || 0) * (parseFloat(inv.ytd_return) || 0)) / 100,
    0
  );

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
      .sort((a, b) => (parseFloat(b.ytd_return) || 0) - (parseFloat(a.ytd_return) || 0))
      .slice(0, 8)
      .map((inv) => ({
        name: inv.name.length > 20 ? inv.name.substring(0, 20) + '...' : inv.name,
        return: parseFloat(inv.ytd_return) || 0,
        value: parseFloat(inv.value) || 0,
        color: getTypeColor(inv.type),
      }));
  };

  const getRiskBreakdown = () => {
    const low = investments
      .filter((i) => i.risk_level === 'low')
      .reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    const medium = investments
      .filter((i) => i.risk_level === 'medium')
      .reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    const high = investments
      .filter((i) => i.risk_level === 'high')
      .reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
    return [
      { name: 'Low Risk', value: low, color: '#10B981' },
      { name: 'Medium Risk', value: medium, color: '#F59E0B' },
      { name: 'High Risk', value: high, color: '#EF4444' },
    ].filter((r) => r.value > 0);
  };

  const openAddModal = () => {
    setEditingId(null);
    setNewInvestment({
      name: '',
      type: 'tfsa',
      value: '',
      return_rate: '',
      ytd_return: '',
      provider: '',
      risk_level: 'medium',
      last_updated: new Date().toISOString().split('T')[0],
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
      const existing = editingId ? investments.find((i) => i.id === editingId) : undefined;
      const holdings = existing?.holdings;
      const cashBal = existing?.cash_balance;
      const computedVal =
        holdings && holdings.length > 0
          ? String(computeAccountValueWithHoldings(holdings, cashBal || '0', currency))
          : newInvestment.value || '0';

      const payload: Omit<Investment, 'id'> = {
        name: newInvestment.name,
        type: (newInvestment.type || 'tfsa') as Investment['type'],
        value: computedVal,
        return_rate: newInvestment.return_rate || '0',
        ytd_return: newInvestment.ytd_return || '0',
        provider: newInvestment.provider || 'Self-Directed',
        risk_level: (newInvestment.risk_level || 'medium') as Investment['risk_level'],
        last_updated: new Date().toISOString().split('T')[0],
        ...(holdings ? { holdings } : {}),
        ...(cashBal !== undefined ? { cash_balance: cashBal } : {}),
      };
      if (editingId) {
        await updateInvestment(editingId, payload);
      } else {
        await addInvestment(payload);
      }
      setEditingId(null);
      setShowAddModal(false);
    } catch (error) {
      console.error('Error saving investment: ', error);
      alert('Failed to save investment.');
    }
  };

  const deleteInvestment = async (id: string) => {
    if (!confirm('Are you sure you want to delete this investment?')) return;
    try {
      await removeInvestment(id);
    } catch (error) {
      console.error('Error removing investment: ', error);
    }
  };

  // Manage Stocks inside an Investment Account
  const openManageStocks = (inv: Investment) => {
    setManagingAccountId(inv.id);
    setEditingHoldingId(null);
    setStockForm({ symbol: '', shares: '', avgCost: '' });
    setCashBalanceDraft(inv.cash_balance || '0');
    setSyncError(null);
  };

  const handleSaveStockHolding = async () => {
    if (!managingAccount) return;
    const symbol = stockForm.symbol.trim().toUpperCase();
    const shares = parseFloat(stockForm.shares);
    if (!symbol || !Number.isFinite(shares) || shares <= 0) return;

    const avgCostNum = stockForm.avgCost ? parseFloat(stockForm.avgCost) : undefined;
    setSyncingStocks(true);
    setSyncError(null);

    let quoteData: {
      symbol: string;
      name?: string;
      price?: number;
      previousClose?: number;
      dayChangePercent?: number;
      currency?: string;
      fxToPortfolio?: number;
      updatedAt?: string;
    } = { symbol };

    try {
      const res = await fetchYahooQuotes([symbol], currency);
      const q = res.quotes[symbol];
      if (q) {
        const qCcy = (q.currency || currency).toUpperCase();
        const fx = res.fxRatesToTarget?.[qCcy] ?? 1;
        quoteData = {
          symbol: q.symbol,
          name: q.name,
          price: q.price,
          previousClose: q.previousClose,
          dayChangePercent: q.dayChangePercent,
          currency: qCcy,
          fxToPortfolio: fx,
          updatedAt: q.updatedAt,
        };
      } else if (res.errors?.[symbol]) {
        const errText = res.errors[symbol];
        const isRateLimit = /429|rate|cooldown|timeout|temporarily/i.test(errText);
        setSyncError(
          isRateLimit
            ? `Live market quote providers were rate-limited (${errText}). Saved "${symbol}" — click Sync Prices to refresh.`
            : `Could not resolve market quote for "${symbol}" (${errText}). Saved with manual cost.`
        );
      }
    } catch {
      setSyncError('Market quote service unreachable — saved holding using your cost basis.');
    } finally {
      setSyncingStocks(false);
    }

    const existingHoldings = managingAccount.holdings || [];
    const existingTarget = editingHoldingId
      ? existingHoldings.find((h) => h.id === editingHoldingId)
      : undefined;

    const nextHolding: StockHolding = {
      id: editingHoldingId || `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: quoteData.symbol,
      name: quoteData.name || existingTarget?.name || quoteData.symbol,
      shares,
      avgCost: Number.isFinite(avgCostNum) ? avgCostNum : existingTarget?.avgCost,
      lastPrice: quoteData.price ?? existingTarget?.lastPrice ?? avgCostNum,
      previousClose: quoteData.previousClose ?? existingTarget?.previousClose,
      dayChangePercent: quoteData.dayChangePercent ?? existingTarget?.dayChangePercent,
      currency: quoteData.currency ?? existingTarget?.currency ?? currency,
      fxToPortfolio: quoteData.fxToPortfolio ?? existingTarget?.fxToPortfolio ?? 1,
      lastSyncedAt: quoteData.updatedAt || existingTarget?.lastSyncedAt,
    };

    const nextHoldings = editingHoldingId
      ? existingHoldings.map((h) => (h.id === editingHoldingId ? nextHolding : h))
      : [...existingHoldings, nextHolding];

    const nextVal = computeAccountValueWithHoldings(nextHoldings, cashBalanceDraft || '0', currency);
    const { id: _id, ...rest } = managingAccount;
    await updateInvestment(managingAccount.id, {
      ...rest,
      holdings: nextHoldings,
      cash_balance: cashBalanceDraft || '0',
      value: String(nextVal),
      last_updated: new Date().toISOString().split('T')[0],
    });

    setEditingHoldingId(null);
    setStockForm({ symbol: '', shares: '', avgCost: '' });
  };

  const handleDeleteHolding = async (account: Investment, holdingId: string) => {
    if (!confirm('Remove this stock holding from the account?')) return;
    const nextHoldings = (account.holdings || []).filter((h) => h.id !== holdingId);
    const nextVal =
      nextHoldings.length > 0
        ? computeAccountValueWithHoldings(nextHoldings, account.cash_balance || '0', currency)
        : parseFloat(account.cash_balance || account.value || '0') || 0;
    const { id: _id, ...rest } = account;
    await updateInvestment(account.id, {
      ...rest,
      holdings: nextHoldings,
      value: String(nextVal),
      last_updated: new Date().toISOString().split('T')[0],
    });
  };

  const handleSaveCashBalance = async () => {
    if (!managingAccount) return;
    const holdings = managingAccount.holdings || [];
    const nextVal = computeAccountValueWithHoldings(holdings, cashBalanceDraft || '0', currency);
    const { id: _id, ...rest } = managingAccount;
    await updateInvestment(managingAccount.id, {
      ...rest,
      cash_balance: cashBalanceDraft || '0',
      value: String(nextVal),
      last_updated: new Date().toISOString().split('T')[0],
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investments & Stock Portfolio"
        subtitle="Track TFSA, RRSP, RESP, and live Yahoo Finance stock holdings inside each account"
        icon={PieChartIcon}
        accent="emerald"
        actions={
          <>
            {allHoldings.length > 0 && (
              <button
                type="button"
                onClick={() => void syncAllStocksWithYahoo(false)}
                disabled={syncingStocks}
                className="w-full sm:w-auto px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncingStocks ? 'animate-spin' : ''}`} />
                <span>{syncingStocks ? 'Syncing Yahoo...' : 'Sync Yahoo Prices'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 text-white text-sm rounded-xl font-semibold hover:bg-emerald-700 transition-colors shadow-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Account
            </button>
          </>
        }
      />

      {syncError && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: 'Total Portfolio',
            value: formatMoney(totalValue, currency),
            sub: `${investments.length} account${investments.length === 1 ? '' : 's'}`,
            color: 'text-slate-900 dark:text-white',
          },
          {
            label: 'Stocks & ETFs Value',
            value: formatMoney(totalStockValue, currency),
            sub: `${allHoldings.length} ticker${allHoldings.length === 1 ? '' : 's'} · ${
              lastSyncTs ? `Synced ${new Date(lastSyncTs).toLocaleDateString()}` : 'Not synced yet'
            }`,
            color: 'text-indigo-600 dark:text-indigo-400',
          },
          {
            label: 'Today Stock Move',
            value: `${totalStockDayChange >= 0 ? '+' : ''}${formatMoney(totalStockDayChange, currency)}`,
            sub:
              totalStockValue > 0
                ? `${((totalStockDayChange / Math.max(1, totalStockValue - totalStockDayChange)) * 100).toFixed(2)}% daily`
                : 'Add tickers to track daily',
            color:
              totalStockDayChange >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400',
          },
          {
            label: 'Weighted Return',
            value: `${weightedReturn.toFixed(2)}%`,
            sub: `Est. YTD ${formatMoney(totalYTD, currency)}`,
            color: 'text-blue-600 dark:text-blue-400',
          },
        ].map((stat) => (
          <Card key={stat.label}>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {stat.label}
            </p>
            <p className={`text-lg sm:text-2xl font-heading font-bold tabular-nums mt-1 ${stat.color}`}>
              {stat.value}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
              {stat.sub}
            </p>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <SegmentedTabs
        tabs={[
          { id: 'overview', label: 'Accounts' },
          { id: 'holdings', label: `Stocks & ETFs (${allHoldings.length})` },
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
          <Card
            title="Your Investment Accounts"
            subtitle="Click 'Stocks' on any account to add tickers synced daily with Yahoo Finance"
          >
            <div className="space-y-3">
              {investments.map((inv) => {
                const Icon = getTypeIcon(inv.type);
                const isPositive = (parseFloat(inv.ytd_return) || 0) >= 0;
                const holdingsCount = inv.holdings?.length || 0;
                return (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-3 p-4 bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 rounded-2xl hover:border-slate-300 dark:hover:border-slate-700 transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: getTypeColor(inv.type) + '20' }}
                      >
                        <Icon className="w-5 h-5" style={{ color: getTypeColor(inv.type) }} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {inv.name}
                          </h4>
                          {holdingsCount > 0 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {holdingsCount} stock{holdingsCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {inv.provider} · {getTypeName(inv.type)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="font-bold text-sm text-slate-900 dark:text-white">
                          {formatMoney(parseFloat(inv.value) || 0, currency)}
                        </p>
                        <p
                          className={`text-xs flex items-center justify-end gap-0.5 ${
                            isPositive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          {inv.ytd_return}% YTD
                        </p>
                      </div>

                      <div className="flex items-center gap-1 ml-1">
                        <button
                          type="button"
                          onClick={() => openManageStocks(inv)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1"
                          title="Manage stocks in this account"
                        >
                          <Layers className="w-3 h-3" />
                          Stocks
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(inv)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg"
                          title="Edit investment"
                          aria-label={`Edit ${inv.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteInvestment(inv.id)}
                          className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg"
                          title="Delete investment"
                          aria-label={`Delete ${inv.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {investments.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-8">
                  No investment accounts yet. Click &ldquo;Add Account&rdquo; to begin.
                </p>
              )}
            </div>
          </Card>

          {/* Canadian Account Summary */}
          <Card title="Account Type Summary" subtitle="Aggregated across TFSA, RRSP, RESP, Non-Registered & Stocks">
            <div className="space-y-3">
              {['tfsa', 'rrsp', 'resp', 'corp', 'non_registered', 'stocks', 'bonds', 'gics', 'savings', 'rental'].map((type) => {
                const accounts = investments.filter((i) => i.type === type);
                if (accounts.length === 0) return null;
                const total = accounts.reduce((sum, i) => sum + (parseFloat(i.value) || 0), 0);
                const Icon = getTypeIcon(type);
                return (
                  <div
                    key={type}
                    className="flex items-center justify-between p-3.5 bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 rounded-2xl"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: getTypeColor(type) + '20' }}
                      >
                        <Icon className="w-4 h-4" style={{ color: getTypeColor(type) }} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-slate-900 dark:text-white">{getTypeName(type)}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {accounts.length} account{accounts.length > 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <p className="font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                      {formatMoney(total, currency)}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Registered Tax-Sheltered Contribution Room Tracker */}
          {(() => {
            const tfsaUsed = investments
              .filter((i) => i.type === 'tfsa')
              .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
            const rrspUsed = investments
              .filter((i) => i.type === 'rrsp')
              .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
            const respUsed = investments
              .filter((i) => i.type === 'resp')
              .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);

            const annualEarnedEst =
              income
                .filter((inc) => inc.source_type === 'salary' || inc.source_type === 'freelance')
                .reduce((s, inc) => s + (parseFloat(inc.amount) || 0) * 12, 0) || 100000;
            const defaultRrspLimit = Math.min(32490, Math.round(annualEarnedEst * 0.18));

            const tfsaLimit = parseFloat(preferences.registeredLimits?.tfsaRoom || '95000') || 95000;
            const rrspLimit =
              parseFloat(preferences.registeredLimits?.rrspRoom || String(Math.max(defaultRrspLimit, rrspUsed))) ||
              Math.max(defaultRrspLimit, 32490);
            const respLimit = parseFloat(preferences.registeredLimits?.respRoom || '50000') || 50000;

            const rooms: {
              key: 'tfsa' | 'rrsp' | 'resp';
              field: 'tfsaRoom' | 'rrspRoom' | 'respRoom';
              label: string;
              used: number;
              limit: number;
              bar: string;
              note: string;
            }[] = [
              {
                key: 'tfsa',
                field: 'tfsaRoom',
                label: 'TFSA Cumulative Room',
                used: tfsaUsed,
                limit: tfsaLimit,
                bar: 'bg-emerald-500',
                note: '2026 annual addition: $7,000',
              },
              {
                key: 'rrsp',
                field: 'rrspRoom',
                label: 'RRSP Deduction Limit',
                used: rrspUsed,
                limit: rrspLimit,
                bar: 'bg-blue-500',
                note: '18% of prior-year earned income (up to $32,490/yr)',
              },
              {
                key: 'resp',
                field: 'respRoom',
                label: 'RESP Lifetime Room',
                used: respUsed,
                limit: respLimit,
                bar: 'bg-amber-500',
                note: '$50,000 lifetime cap per beneficiary + 20% CESG match',
              },
            ];

            return (
              <Card
                title="Registered Contribution Room (TFSA · RRSP · RESP)"
                subtitle="Click any room limit to customize from your CRA My Account notice"
                className="lg:col-span-2"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {rooms.map((r) => {
                    const remaining = Math.max(0, r.limit - r.used);
                    const pct = r.limit > 0 ? Math.min(100, (r.used / r.limit) * 100) : 0;
                    return (
                      <div
                        key={r.key}
                        className="p-4 rounded-2xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{r.label}</span>
                          {editingRoomKey === r.key ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                value={roomDraft}
                                onChange={(e) => setRoomDraft(e.target.value)}
                                className="w-24 px-2 py-0.5 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  updatePreferences({
                                    registeredLimits: {
                                      ...(preferences.registeredLimits || {}),
                                      [r.field]: roomDraft || String(r.limit),
                                    },
                                  });
                                  setEditingRoomKey(null);
                                }}
                                className="text-[11px] font-bold text-emerald-600 hover:underline"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRoomKey(r.key);
                                setRoomDraft(String(r.limit));
                              }}
                              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 tabular-nums"
                            >
                              Limit {formatMoney(r.limit, currency)} <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-baseline justify-between tabular-nums">
                          <span className="text-lg font-heading font-bold text-slate-900 dark:text-white">
                            {formatMoney(r.used, currency)}
                          </span>
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatMoney(remaining, currency)} room left
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white dark:bg-slate-900 overflow-hidden">
                          <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.note}</p>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })()}
        </div>
      )}

      {/* TAB: STOCKS & ETF HOLDINGS ACROSS ALL ACCOUNTS */}
      {activeTab === 'holdings' && (
        <div className="space-y-6">
          <Card
            title="Live Stock & ETF Holdings (Yahoo Finance)"
            subtitle="Daily quotes automatically recalculate each account's value and your total net worth"
            headerAction={
              <div className="flex items-center gap-2">
                {investments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openManageStocks(investments[0])}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-95 inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Stock
                  </button>
                )}
              </div>
            }
          >
            {allHoldings.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-semibold">Ticker</th>
                      <th className="py-2.5 px-3 font-semibold">Account</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Shares</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Live Price</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Day %</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Market Value</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Gain / Loss</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {allHoldings.map(({ holding, account }) => {
                      const price = holding.lastPrice ?? holding.avgCost ?? 0;
                      const fx = getHoldingFxFactor(holding, currency);
                      const quoteCcy = (holding.currency || currency).toUpperCase();
                      const mktVal = holding.shares * price * fx;
                      const costBasis =
                        holding.avgCost !== undefined ? holding.shares * holding.avgCost * fx : null;
                      const gain = costBasis !== null ? mktVal - costBasis : null;
                      const dayPct = holding.dayChangePercent ?? 0;
                      return (
                        <tr key={holding.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <p className="font-bold text-slate-900 dark:text-white">{holding.symbol}</p>
                              {quoteCcy !== currency && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                  {quoteCcy}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                              {holding.name || holding.symbol}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                              {account.name}
                            </span>
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              {getTypeName(account.type)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-200">
                            {holding.shares}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-slate-900 dark:text-white">
                            {formatMoney(price, quoteCcy, 2)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold ${
                              dayPct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {dayPct >= 0 ? '+' : ''}
                            {dayPct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                            {formatMoney(mktVal, currency)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold ${
                              gain === null
                                ? 'text-slate-400'
                                : gain >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {gain === null ? '—' : `${gain >= 0 ? '+' : ''}${formatMoney(gain, currency)}`}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  openManageStocks(account);
                                  setEditingHoldingId(holding.id);
                                  setStockForm({
                                    symbol: holding.symbol,
                                    shares: String(holding.shares),
                                    avgCost: holding.avgCost !== undefined ? String(holding.avgCost) : '',
                                  });
                                }}
                                className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                                aria-label={`Edit ${holding.symbol}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteHolding(account, holding.id)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                aria-label={`Delete ${holding.symbol}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-10 space-y-3">
                <TrendingUp className="w-10 h-10 text-indigo-500 mx-auto opacity-80" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No stock or ETF tickers linked yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Add tickers like <span className="font-mono font-semibold">VFV.TO</span>,{' '}
                  <span className="font-mono font-semibold">XEQT.TO</span>, or{' '}
                  <span className="font-mono font-semibold">AAPL</span> inside any TFSA, RRSP, or Non-Registered account to sync daily Yahoo Finance prices automatically.
                </p>
                {investments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openManageStocks(investments[0])}
                    className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-xl hover:bg-indigo-700"
                  >
                    + Add Stocks to {investments[0].name}
                  </button>
                )}
              </div>
            )}
          </Card>

          {allHoldings.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Cost Basis</p>
                <p className="text-xl font-heading font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  {formatMoney(totalStockCostBasis, currency)}
                </p>
              </Card>
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Market Value</p>
                <p className="text-xl font-heading font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                  {formatMoney(totalStockValue, currency)}
                </p>
              </Card>
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Unrealized Gain / Loss</p>
                <p
                  className={`text-xl font-heading font-bold tabular-nums mt-1 ${
                    totalStockValue - totalStockCostBasis >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {totalStockValue - totalStockCostBasis >= 0 ? '+' : ''}
                  {formatMoney(totalStockValue - totalStockCostBasis, currency)}
                </p>
              </Card>
            </div>
          )}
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
                  <Tooltip content={<ChartTooltip currency={currency} />} />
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
                  <Tooltip content={<ChartTooltip currency={currency} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-6">
              {getRiskBreakdown().map((item) => (
                <div key={item.name} className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                    {item.name}: {formatMoney(item.value, currency)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Performance Chart */}
          <Card title="YTD Performance by Account">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getPerformanceData()} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" />
                  <XAxis type="number" tickFormatter={(v) => `${v}%`} stroke="#64748B" />
                  <YAxis type="category" dataKey="name" width={120} fontSize={10} stroke="#64748B" />
                  <Tooltip content={<ChartTooltip formatter={(v) => `${v.toFixed(2)}%`} />} />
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
                .sort((a, b) => (parseFloat(b.ytd_return) || 0) - (parseFloat(a.ytd_return) || 0))
                .slice(0, 5)
                .map((inv, idx) => {
                  const gain = ((parseFloat(inv.value) || 0) * (parseFloat(inv.ytd_return) || 0)) / 100;
                  return (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 rounded-xl"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs flex items-center justify-center font-bold">
                          {idx + 1}
                        </span>
                        <div>
                          <p className="font-semibold text-sm text-slate-900 dark:text-white">{inv.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{inv.provider}</p>
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                          +{inv.ytd_return}%
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatMoney(gain, currency)}
                        </p>
                      </div>
                    </div>
                  );
                })}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'projection' &&
        (() => {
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
              <Card
                title="Compound Growth & Retirement Projection"
                subtitle={`Projected at your portfolio's weighted return (${(weightedReturn || 7).toFixed(2)}%/yr)`}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Monthly Contribution</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatMoney(monthlyContribution, currency)}/mo
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5000}
                      step={100}
                      value={monthlyContribution}
                      onChange={(e) => setMonthlyContribution(Number(e.target.value))}
                      className="w-full accent-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Time Horizon</span>
                      <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {horizonYears} years
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={35}
                      step={1}
                      value={horizonYears}
                      onChange={(e) => setHorizonYears(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                  <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl text-center">
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium uppercase">
                      Projected Value ({horizonYears}Y)
                    </p>
                    <p className="text-2xl font-bold tabular-nums text-emerald-900 dark:text-emerald-200 mt-1">
                      {formatMoney(finalBalance, currency)}
                    </p>
                  </div>
                  <div className="p-4 bg-blue-50 dark:bg-blue-950/40 rounded-xl text-center">
                    <p className="text-xs text-blue-600 dark:text-blue-400 font-medium uppercase">
                      Total Contributed
                    </p>
                    <p className="text-2xl font-bold tabular-nums text-blue-900 dark:text-blue-200 mt-1">
                      {formatMoney(totalContrib, currency)}
                    </p>
                  </div>
                  <div className="p-4 bg-purple-50 dark:bg-purple-950/40 rounded-xl text-center">
                    <p className="text-xs text-purple-600 dark:text-purple-400 font-medium uppercase">
                      Compound Growth
                    </p>
                    <p className="text-2xl font-bold tabular-nums text-purple-900 dark:text-purple-200 mt-1">
                      {formatMoney(totalGrowth, currency)}
                    </p>
                  </div>
                </div>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={projData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B822" />
                      <XAxis dataKey="year" fontSize={11} stroke="#64748B" />
                      <YAxis fontSize={11} stroke="#64748B" tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                      <Tooltip content={<ChartTooltip currency={currency} />} />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="#10B981"
                        fill="#10B98130"
                        strokeWidth={2}
                        name="Projected Portfolio"
                      />
                      <Area
                        type="monotone"
                        dataKey="contributed"
                        stroke="#3B82F6"
                        fill="#3B82F620"
                        strokeWidth={2}
                        name="Principal Contributed"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          );
        })()}

      {/* Canadian Investment Insights */}
      <Card title="Canadian Investment Insights" subtitle="Tax-advantaged planning tips">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-[#F4F6F9]/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">TFSA vs RRSP</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              TFSA is better if you&apos;re in a lower tax bracket. RRSP benefits more in higher brackets with larger deductions.
            </p>
          </div>
          <div className="p-4 bg-[#F4F6F9]/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">Contribution Room</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              2026 TFSA limit is $7,000. RRSP is 18% of previous year&apos;s earned income, up to $32,490.
            </p>
          </div>
          <div className="p-4 bg-[#F4F6F9]/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <Building2 className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              <h4 className="font-semibold text-slate-900 dark:text-white">Diversification</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Consider holding US stocks in RRSP to avoid 15% withholding tax on dividends paid to US companies.
            </p>
          </div>
        </div>
      </Card>

      {/* Add/Edit Investment Account Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => {
          setShowAddModal(false);
          setEditingId(null);
        }}
        title={editingId ? 'Edit Investment Account' : 'Add New Investment Account'}
        subtitle="Track TFSA, RRSP, stocks, or savings accounts"
        maxWidth="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddModal(false);
                setEditingId(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddInvestment}
              className="px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700"
            >
              {editingId ? 'Save Changes' : 'Add Account'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Account Name
            </label>
            <input
              type="text"
              value={newInvestment.name}
              onChange={(e) => setNewInvestment({ ...newInvestment, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              placeholder="e.g., Wealthsimple TFSA"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Account Type
              </label>
              <select
                value={newInvestment.type}
                onChange={(e) => setNewInvestment({ ...newInvestment, type: e.target.value as any })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              >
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
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Risk Level
              </label>
              <select
                value={newInvestment.risk_level}
                onChange={(e) => setNewInvestment({ ...newInvestment, risk_level: e.target.value as any })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Current Value ($)
              </label>
              <input
                type="number"
                value={newInvestment.value}
                onChange={(e) => setNewInvestment({ ...newInvestment, value: e.target.value })}
                disabled={Boolean(
                  editingId && (investments.find((i) => i.id === editingId)?.holdings?.length || 0) > 0
                )}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none disabled:opacity-60"
              />
              {editingId && (investments.find((i) => i.id === editingId)?.holdings?.length || 0) > 0 && (
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-1">
                  Auto-calculated from stock holdings + cash
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Return Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={newInvestment.return_rate}
                onChange={(e) => setNewInvestment({ ...newInvestment, return_rate: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                YTD Return (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={newInvestment.ytd_return}
                onChange={(e) => setNewInvestment({ ...newInvestment, ytd_return: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Provider
              </label>
              <input
                type="text"
                value={newInvestment.provider}
                onChange={(e) => setNewInvestment({ ...newInvestment, provider: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                placeholder="e.g., Questrade"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Manage Stocks inside an Investment Account Modal */}
      <Modal
        isOpen={Boolean(managingAccount)}
        onClose={() => {
          setManagingAccountId(null);
          setEditingHoldingId(null);
        }}
        title={managingAccount ? `Stocks in ${managingAccount.name}` : 'Manage Stocks'}
        subtitle="Add tickers (e.g., VFV.TO, XEQT.TO, AAPL) — daily Yahoo Finance updates keep account value synced"
        maxWidth="2xl"
        footer={
          <button
            type="button"
            onClick={() => {
              setManagingAccountId(null);
              setEditingHoldingId(null);
            }}
            className="px-5 py-2 bg-slate-900 dark:bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:opacity-95"
          >
            Done
          </button>
        }
      >
        {managingAccount && (
          <div className="space-y-5">
            {/* Switch Account quickly */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Account:</span>
                <select
                  value={managingAccount.id}
                  onChange={(e) => {
                    const next = investments.find((i) => i.id === e.target.value);
                    if (next) openManageStocks(next);
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {investments.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({getTypeName(i.type)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
                Stocks:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatMoney(
                    computeHoldingsMarketValue(managingAccount.holdings || [], currency),
                    currency
                  )}
                </strong>{' '}
                · Total Account:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatMoney(parseFloat(managingAccount.value) || 0, currency)}
                </strong>
              </div>
            </div>

            {syncError && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{syncError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void syncAllStocksWithYahoo(false)}
                  disabled={syncingStocks}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/60 font-semibold hover:bg-amber-200 dark:hover:bg-amber-900 shrink-0 disabled:opacity-50"
                >
                  Retry Sync
                </button>
              </div>
            )}

            {/* Popular Quick-Pick Tickers */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Popular:</span>
              {POPULAR_TICKERS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => {
                    setStockForm((prev) => ({ ...prev, symbol: sym }));
                    setTickerResults([]);
                  }}
                  className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-600"
                >
                  {sym}
                </button>
              ))}
            </div>

            {/* Add / Edit Stock Form */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end relative">
              <div className="sm:col-span-4 relative">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Yahoo Ticker or Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g., VFV.TO or Apple"
                  value={stockForm.symbol}
                  onChange={(e) => setStockForm({ ...stockForm, symbol: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none font-mono"
                />
                {tickerResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {tickerResults.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => {
                          setStockForm((prev) => ({ ...prev, symbol: item.symbol }));
                          setTickerResults([]);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold font-mono text-slate-900 dark:text-white">
                            {item.symbol}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.name}
                          </p>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                          {item.exchange}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Shares *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="100"
                  value={stockForm.shares}
                  onChange={(e) => setStockForm({ ...stockForm, shares: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Avg Cost / Share
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Optional"
                  value={stockForm.avgCost}
                  onChange={(e) => setStockForm({ ...stockForm, avgCost: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => void handleSaveStockHolding()}
                  disabled={syncingStocks}
                  className="w-full px-3 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-xl hover:bg-indigo-700 disabled:opacity-50"
                >
                  {syncingStocks ? '...' : editingHoldingId ? 'Save' : 'Add'}
                </button>
              </div>
            </div>

            {/* Uninvested Cash Balance inside this account */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div className="text-xs">
                <p className="font-semibold text-slate-700 dark:text-slate-200">Uninvested Cash Balance in Account</p>
                <p className="text-slate-500 dark:text-slate-400">
                  Added to stock market value to keep account total exact
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={cashBalanceDraft}
                  onChange={(e) => setCashBalanceDraft(e.target.value)}
                  className="w-28 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveCashBalance()}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Update Cash
                </button>
              </div>
            </div>

            {/* Holdings List in Modal */}
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(managingAccount.holdings || []).map((h) => {
                const price = h.lastPrice ?? h.avgCost ?? 0;
                const fx = getHoldingFxFactor(h, currency);
                const val = h.shares * price * fx;
                const pct = h.dayChangePercent ?? 0;
                const nativeCcy = (h.currency || currency).toUpperCase();
                const isForeign = nativeCcy !== currency.toUpperCase();
                return (
                  <div
                    key={h.id}
                    className="p-3 rounded-xl bg-[#F4F6F9]/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white font-mono">
                          {h.symbol}
                        </span>
                        {isForeign && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                            {nativeCcy}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            pct >= 0
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          }`}
                        >
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {h.shares} sh @ {formatMoney(price, nativeCcy, 2)}
                        {isForeign ? ` ${nativeCcy}` : ''}
                        {h.avgCost !== undefined ? ` (avg ${formatMoney(h.avgCost, nativeCcy, 2)})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(val, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHoldingId(h.id);
                          setStockForm({
                            symbol: h.symbol,
                            shares: String(h.shares),
                            avgCost: h.avgCost !== undefined ? String(h.avgCost) : '',
                          });
                        }}
                        className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                        aria-label={`Edit ${h.symbol}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteHolding(managingAccount, h.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        aria-label={`Delete ${h.symbol}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {(managingAccount.holdings || []).length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">
                  No stocks added to this account yet. Enter a Yahoo ticker above (e.g. VFV.TO, XEQT.TO, AAPL).
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default InvestmentsTracker;
