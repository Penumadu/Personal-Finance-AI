import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutGrid,
  CreditCard,
  DollarSign,
  Settings,
  X,
  User,
  Bell,
  Shield,
  Moon,
  Sun,
  LogOut,
  Sparkles,
  Wallet,
  RotateCcw,
  Check,
  Search,
  ArrowRight,
  Download,
  Upload,
  Calendar,
  TrendingUp,
  Landmark,
  BarChart3,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { ConfirmProvider, useConfirm } from './context/ConfirmContext';
import { calculateFamilyCashFlow, formatMoney } from './lib/financeMath';
import LoginPage from './components/auth/LoginPage';
import MortgageAnalyzer from './components/MortgageAnalyzer';
import DebtPayoffPlanner from './components/DebtPayoffPlanner';
import IncomeTracker from './components/IncomeTracker';
import InvestmentsTracker from './components/InvestmentsTracker';
import BudgetAnalyzer from './components/BudgetAnalyzer';
import Dashboard from './components/Dashboard';
import FamilySummary from './components/FamilySummary';
import AIInsights from './components/AIInsights';
import AIChatAssistant from './components/AIChatAssistant';
import type { Page } from './types';

type SettingsTab = 'profile' | 'notifications' | 'security' | 'appearance';

const PAGE_LABELS: Record<Page, string> = {
  dashboard: 'Financial Snapshot',
  summary: 'Family Financial Report',
  insights: 'Optimization & What-If Lab',
  income: 'Income & Tax Engine',
  budget: 'Budget & Recurring Bills',
  mortgage: 'Mortgages & BoC Rates',
  debt: 'Debt & Credit Hub',
  'credit-card': 'Debt & Credit Hub · Cards',
  investments: 'Investments & Registered Room',
};

const AppContent: React.FC = () => {
  const { user, logout } = useAuth();
  const confirm = useConfirm();
  const {
    income,
    mortgages,
    recurringBills,
    transactions,
    debts,
    creditCards,
    investments,
    preferences,
    canadaRates,
    rateShockBps,
    updatePreferences,
    resetGuestData,
    exportBackupData,
    importBackupData,
    hasGuestDataToMigrate,
    migrateGuestDataToCloud,
    dismissGuestMigration,
  } = useFinance();

  const [migratingGuest, setMigratingGuest] = useState(false);

  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [showSettings, setShowSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('profile');
  const [profileName, setProfileName] = useState(preferences.fullName);
  const [profileHousehold, setProfileHousehold] = useState(preferences.householdName);
  const [profileTaxRate, setProfileTaxRate] = useState(preferences.effectiveTaxRate);
  const [profileUseNet, setProfileUseNet] = useState(preferences.useNetIncome);
  const [profileCurrency, setProfileCurrency] = useState(preferences.currency);
  const [savedNotice, setSavedNotice] = useState(false);
  const [backupBanner, setBackupBanner] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowCommandPalette(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!user) {
    return <LoginPage />;
  }

  const openSettingsModal = (tab: SettingsTab = 'profile') => {
    setProfileName(preferences.fullName);
    setProfileHousehold(preferences.householdName);
    setProfileTaxRate(preferences.effectiveTaxRate);
    setProfileUseNet(preferences.useNetIncome);
    setProfileCurrency(preferences.currency);
    setSettingsTab(tab);
    setShowSettings(true);
  };

  const handleExportBackup = () => {
    const json = exportBackupData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financeai_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupBanner('Full household backup downloaded.');
    setTimeout(() => setBackupBanner(null), 3000);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { itemCount } = await importBackupData(text);
      setBackupBanner(`Restored ${itemCount} household records from backup.`);
      setTimeout(() => setBackupBanner(null), 3500);
    } catch (err) {
      console.error('Backup restore failed:', err);
      alert('Invalid backup JSON file. Please select a valid FinanceAI JSON export.');
    }
  };

  const displayName = user.isAnonymous
    ? preferences.fullName || 'Guest User'
    : user.displayName || user.email?.split('@')[0] || 'User';

  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'FA';

  const liquidSavings = investments
    .filter((i) => i.type === 'savings')
    .reduce((s, i) => s + (parseFloat(i.value) || 0), 0);

  const shellCashFlow = calculateFamilyCashFlow({
    income,
    mortgages,
    recurringBills,
    transactions,
    debts,
    creditCards,
    effectiveTaxRate: preferences.effectiveTaxRate,
    useNetIncome: preferences.useNetIncome,
    liquidSavings,
    rateOptions: { bocRates: canadaRates, rateShockBps },
  });

  const activeDebtCount =
    debts.filter((d) => (parseFloat(d.balance) || 0) > 0).length +
    creditCards.filter((c) => (parseFloat(c.balance) || 0) > 0).length;

  const navGroups: {
    heading: string;
    items: {
      id: Page;
      matchIds?: Page[];
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      iconBg: string;
      badge?: string;
      badgeTone?: 'red' | 'emerald' | 'slate';
    }[];
  }[] = [
    {
      heading: 'Workspace',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: LayoutGrid,
          iconBg: 'bg-violet-50 text-[#7C4DFF] dark:bg-violet-950/70 dark:text-violet-300',
        },
        {
          id: 'summary',
          label: 'Family Report',
          icon: BarChart3,
          iconBg: 'bg-sky-50 text-[#1D9BF0] dark:bg-sky-950/70 dark:text-sky-300',
        },
        {
          id: 'insights',
          label: 'Optimization Lab',
          icon: Sparkles,
          iconBg: 'bg-orange-50 text-[#FF4A22] dark:bg-orange-950/70 dark:text-orange-300',
        },
      ],
    },
    {
      heading: 'Planning & Accounts',
      items: [
        {
          id: 'income',
          label: 'Income & Tax',
          icon: DollarSign,
          iconBg: 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-300',
        },
        {
          id: 'budget',
          label: 'Budget & Bills',
          icon: Wallet,
          iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-300',
          badge: shellCashFlow.isDeficit ? 'Deficit' : 'Surplus',
          badgeTone: shellCashFlow.isDeficit ? 'red' : 'emerald',
        },
        {
          id: 'mortgage',
          label: 'Mortgages',
          icon: Landmark,
          iconBg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300',
          badge: mortgages.length > 0 ? String(mortgages.length) : undefined,
          badgeTone: 'slate',
        },
        {
          id: 'debt',
          matchIds: ['debt', 'credit-card'],
          label: 'Loans & Credit',
          icon: CreditCard,
          iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300',
          badge: activeDebtCount > 0 ? String(activeDebtCount) : undefined,
          badgeTone: 'slate',
        },
        {
          id: 'investments',
          label: 'Investments',
          icon: TrendingUp,
          iconBg: 'bg-purple-50 text-[#7C4DFF] dark:bg-purple-950/70 dark:text-purple-300',
        },
      ],
    },
  ];

  const allCommandItems = [
    { id: 'dashboard' as Page, label: 'Dashboard Overview', icon: LayoutGrid },
    { id: 'summary' as Page, label: 'Family Financial Report & PDF', icon: BarChart3 },
    { id: 'insights' as Page, label: 'Optimization & What-If Lab', icon: Sparkles },
    { id: 'income' as Page, label: 'Income & Tax Engine', icon: DollarSign },
    { id: 'budget' as Page, label: 'Budget & Recurring Bills', icon: Wallet },
    { id: 'mortgage' as Page, label: 'Mortgages & BoC Rate Simulator', icon: Landmark },
    { id: 'debt' as Page, label: 'Loans (Car, LOC, HELOC) & Credit Hub', icon: CreditCard },
    { id: 'credit-card' as Page, label: 'Credit Cards & Balance Transfer', icon: CreditCard },
    { id: 'investments' as Page, label: 'Investments & Registered Room (TFSA/RRSP/RESP)', icon: TrendingUp },
  ];

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={setCurrentPage} />;
      case 'summary':
        return <FamilySummary onNavigate={setCurrentPage} />;
      case 'mortgage':
        return <MortgageAnalyzer />;
      case 'credit-card':
        return <DebtPayoffPlanner key="cards-tab" initialTab="cards" />;
      case 'debt':
        return <DebtPayoffPlanner key="payoff-tab" initialTab="payoff" />;
      case 'budget':
        return <BudgetAnalyzer />;
      case 'investments':
        return <InvestmentsTracker />;
      case 'income':
        return <IncomeTracker />;
      case 'insights':
        return <AIInsights onNavigate={setCurrentPage} />;
      default:
        return <Dashboard onNavigate={setCurrentPage} />;
    }
  };

  const handleSaveProfile = () => {
    updatePreferences({
      fullName: profileName,
      householdName: profileHousehold || 'The Finance Family',
      effectiveTaxRate: Math.max(0, Math.min(60, Number(profileTaxRate) || 0)),
      useNetIncome: profileUseNet,
      currency: profileCurrency,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const todayLabel = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-[#ECEEF2] dark:bg-[#0B0E14] bento-frame font-sans text-[#111827] dark:text-slate-100 selection:bg-violet-200 dark:selection:bg-violet-900 flex transition-colors duration-200">
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportBackup}
      />

      {/* Outcrowd Floating Bento Left Sidebar Dock */}
      <aside className="hidden lg:flex w-[260px] shrink-0 flex-col justify-between bg-white/95 dark:bg-[#131722]/95 backdrop-blur-md border border-white/90 dark:border-slate-800/90 rounded-[24px] shadow-[0_12px_32px_-12px_rgba(15,23,42,0.08),0_1px_3px_rgba(15,23,42,0.03)] sticky top-3.5 my-3.5 ml-3.5 h-[calc(100vh-1.75rem)] px-3.5 py-5 select-none">
        <div className="space-y-6">
          {/* Brand Header */}
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-3">
              <div
                className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-[#111827] to-[#27324A] dark:from-[#7C4DFF] dark:to-[#5B32D6] text-white flex items-center justify-center shadow-md shadow-slate-900/10"
                aria-hidden="true"
              >
                <DollarSign className="w-4.5 h-4.5" />
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF4A22] ring-2 ring-white dark:ring-[#131722]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-heading font-bold text-[#111827] dark:text-white tracking-[-0.02em]">
                    FinanceAI
                  </span>
                  {user.isAnonymous && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#FCEEE9] text-[#FF4A22] dark:bg-orange-950/60 dark:text-orange-300">
                      Demo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 truncate max-w-[145px]">
                  {preferences.householdName}
                </p>
              </div>
            </div>
          </div>

          {/* Navigation Groups */}
          <nav className="space-y-5" aria-label="Primary Sidebar">
            {navGroups.map((group) => (
              <div key={group.heading}>
                <p className="px-2.5 mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                  {group.heading}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.matchIds
                      ? item.matchIds.includes(currentPage)
                      : currentPage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCurrentPage(item.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-2xl text-left text-[13px] transition-all duration-150 group ${
                          active
                            ? 'bg-[#111827] dark:bg-[#7C4DFF] text-white font-semibold shadow-[0_6px_18px_-6px_rgba(17,24,39,0.35)]'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-[#F4F5F8] dark:hover:bg-slate-800/70 hover:text-[#111827] dark:hover:text-white font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                              active ? 'bg-white/15 text-white' : item.iconBg
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0 tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : item.badgeTone === 'red'
                                ? 'bg-[#FEECE9] text-[#FF4A22] dark:bg-rose-950/60 dark:text-rose-300'
                                : item.badgeTone === 'emerald'
                                ? 'bg-[#EAFBF0] text-[#16A34A] dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-[#F4F5F8] text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Folder-Tab Cash-Flow & Backup Card */}
        <div className="space-y-3">
          <div className="relative pt-2">
            <div
              className={`absolute top-0 left-0 w-12 h-3.5 rounded-t-xl ${
                shellCashFlow.isDeficit
                  ? 'bg-[#FFC5B7] dark:bg-rose-900/60'
                  : 'bg-[#CBEFD8] dark:bg-emerald-900/60'
              }`}
              aria-hidden="true"
            />
            <div className="relative p-3.5 rounded-2xl bg-[#F4F5F8] dark:bg-slate-800/70 border border-slate-200/60 dark:border-slate-700/70">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Monthly Cash Flow
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                    shellCashFlow.isDeficit
                      ? 'bg-[#FEECE9] text-[#FF4A22] dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-[#EAFBF0] text-[#16A34A] dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  {shellCashFlow.isDeficit ? '▼ Deficit' : '▲ Surplus'}
                </span>
              </div>
              <p className="text-lg font-normal tracking-[-0.02em] tabular-nums text-[#111827] dark:text-white">
                {shellCashFlow.monthlyNetCashFlow > 0 ? '+' : ''}
                {formatMoney(shellCashFlow.monthlyNetCashFlow, preferences.currency)}
                <span className="text-xs text-slate-400">/mo</span>
              </p>
              <div className="grid grid-cols-2 gap-1.5 mt-3">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-700 text-[11px] font-semibold text-[#111827] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  title="Download full JSON backup"
                >
                  <Download className="w-3 h-3" aria-hidden="true" /> Backup
                </button>
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-700 text-[11px] font-semibold text-[#111827] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  title="Restore from JSON backup"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" /> Restore
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-2 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  user.isAnonymous ? 'bg-[#FF4A22]' : 'bg-[#16A34A]'
                }`}
              />
              {user.isAnonymous ? 'Local Storage' : 'Firebase Cloud'}
            </span>
            <span className="font-semibold text-slate-600 dark:text-slate-300">{preferences.currency}</span>
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Outcrowd Floating Bento Top Bar */}
        <div className="sticky top-0 z-40 px-4 sm:px-6 lg:px-7 pt-3.5 pb-1">
          <header className="h-14 bg-white/95 dark:bg-[#131722]/95 backdrop-blur-md border border-white/90 dark:border-slate-800/90 rounded-[20px] shadow-[0_8px_24px_-10px_rgba(15,23,42,0.07),0_1px_3px_rgba(15,23,42,0.03)] px-4 sm:px-5 flex items-center justify-between gap-4 max-w-[1400px] mx-auto w-full">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="lg:hidden relative w-8 h-8 rounded-xl bg-[#111827] dark:bg-[#7C4DFF] text-white flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <DollarSign className="w-4 h-4" />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FF4A22]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="hidden sm:inline font-medium">{preferences.householdName}</span>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
                  <span className="font-semibold text-[#111827] dark:text-white truncate">
                    {PAGE_LABELS[currentPage]}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setCommandQuery('');
                  setShowCommandPalette(true);
                }}
                aria-label="Open quick jump command palette"
                className="md:hidden p-2 text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white hover:bg-[#F4F5F8] dark:hover:bg-slate-800 rounded-xl transition-colors"
                title="Search & Jump (⌘K)"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCommandQuery('');
                  setShowCommandPalette(true);
                }}
                aria-label="Open quick jump command palette"
                className="hidden md:flex items-center gap-2.5 px-3 py-1.5 text-xs text-slate-400 bg-[#F4F5F8] dark:bg-slate-800/90 hover:bg-[#EAECEF] dark:hover:bg-slate-800 rounded-xl transition-colors w-52 justify-between"
              >
                <span className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Jump to module...</span>
                </span>
                <kbd className="px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-[#131722] text-slate-600 dark:text-slate-300 rounded-md shadow-sm">
                  ⌘K
                </kbd>
              </button>

              <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800/90 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-[#7C4DFF]" aria-hidden="true" />
                <span>{todayLabel}</span>
              </div>

              <button
                type="button"
                onClick={() => updatePreferences({ darkMode: !preferences.darkMode })}
                aria-label={preferences.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="p-2 text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white hover:bg-[#F4F5F8] dark:hover:bg-slate-800 rounded-xl transition-colors"
                title={preferences.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {preferences.darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettingsModal('profile')}
                aria-label="Open settings"
                className="p-2 text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white hover:bg-[#F4F5F8] dark:hover:bg-slate-800 rounded-xl transition-colors"
                title="Settings"
              >
                <Settings className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="p-2 text-slate-500 hover:text-[#FF4A22] dark:text-slate-400 dark:hover:text-rose-400 hover:bg-[#FEECE9] dark:hover:bg-rose-950/40 rounded-xl transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => openSettingsModal('profile')}
                aria-label="Open profile and settings"
                className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl bg-[#F4F5F8] dark:bg-slate-800 hover:bg-[#EAECEF] dark:hover:bg-slate-700 transition-colors"
                title="Profile & Settings"
              >
                <span className="h-7 w-7 rounded-lg bg-[#111827] dark:bg-[#7C4DFF] text-white text-xs font-semibold flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-[#111827] dark:text-slate-200 max-w-[100px] truncate">
                  {displayName}
                </span>
              </button>
            </div>
          </header>
        </div>

        {backupBanner && (
          <div className="mx-4 sm:mx-6 lg:mx-7 mt-2 rounded-2xl bg-[#EAFBF0] dark:bg-emerald-950/60 border border-[#C2EAD1] dark:border-emerald-800 text-[#15803D] dark:text-emerald-200 text-xs font-semibold px-4 py-2 text-center">
            {backupBanner}
          </div>
        )}

        {hasGuestDataToMigrate && (
          <div className="mx-4 sm:mx-6 lg:mx-7 mt-2 rounded-2xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 max-w-[1400px] lg:mx-auto w-[calc(100%-2rem)] sm:w-[calc(100%-3rem)] lg:w-[calc(100%-3.5rem)]">
            <div className="flex items-center gap-2.5 text-xs text-violet-900 dark:text-violet-100">
              <Sparkles className="w-4 h-4 text-[#7C4DFF] shrink-0" />
              <span>
                <strong>Local Guest data found on this browser.</strong> Import it into your cloud account?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={migratingGuest}
                onClick={async () => {
                  setMigratingGuest(true);
                  try {
                    const res = await migrateGuestDataToCloud();
                    setBackupBanner(`Imported ${res.itemCount} guest records into your cloud account.`);
                    setTimeout(() => setBackupBanner(null), 5000);
                  } catch (err) {
                    console.error('Guest migration failed:', err);
                    alert('Could not migrate guest data. Please try again.');
                  } finally {
                    setMigratingGuest(false);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[#7C4DFF] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50"
              >
                {migratingGuest ? 'Importing...' : 'Import to Cloud'}
              </button>
              <button
                type="button"
                onClick={dismissGuestMigration}
                className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Page Content (extra bottom padding ensures floating Ask AI Advisor pill never obscures bottom-right cards) */}
        <main className="flex-1 px-4 sm:px-6 lg:px-7 py-4 lg:py-5 max-w-[1400px] w-full mx-auto pb-28 lg:pb-20">
          {renderPage()}
        </main>
      </div>

      {/* Floating Mobile Bottom Bento Pill Dock */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-2.5 inset-x-3 bg-white/95 dark:bg-[#131722]/95 backdrop-blur-md border border-white/90 dark:border-slate-800 rounded-[22px] px-2 py-1.5 z-40 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)]"
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {navGroups.flatMap((g) => g.items).map((item) => {
            const Icon = item.icon;
            const active = item.matchIds
              ? item.matchIds.includes(currentPage)
              : currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCurrentPage(item.id)}
                className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-2xl shrink-0 transition-colors ${
                  active
                    ? 'bg-[#111827] dark:bg-[#7C4DFF] text-white font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Floating AI Advisor Chat */}
      <AIChatAssistant onNavigate={setCurrentPage} />

      {/* Command Palette (⌘K) */}
      {showCommandPalette && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/45 backdrop-blur-sm flex items-start justify-center pt-[14vh] p-4"
          onClick={() => setShowCommandPalette(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 rounded-[24px] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Jump to a module or action..."
                className="flex-1 bg-transparent text-sm text-[#111827] dark:text-white placeholder:text-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCommandPalette(false)}
                className="text-[11px] px-2 py-0.5 rounded-md bg-[#F4F5F8] dark:bg-slate-800 text-slate-500 font-semibold"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2.5 space-y-1">
              {allCommandItems
                .filter((item) => item.label.toLowerCase().includes(commandQuery.toLowerCase()))
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentPage(item.id);
                        setShowCommandPalette(false);
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm text-[#111827] dark:text-slate-200 hover:bg-[#F4F5F8] dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="flex items-center gap-3 font-medium">
                        <Icon className="w-4 h-4 text-[#7C4DFF]" />
                        {item.label}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-50" />
                    </button>
                  );
                })}
              <button
                type="button"
                onClick={() => {
                  handleExportBackup();
                  setShowCommandPalette(false);
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm text-[#111827] dark:text-slate-200 hover:bg-[#F4F5F8] dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-3 font-medium">
                  <Download className="w-4 h-4 text-slate-400" />
                  Download Full Household Backup (JSON)
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCommandPalette(false);
                  restoreInputRef.current?.click();
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm text-[#111827] dark:text-slate-200 hover:bg-[#F4F5F8] dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-3 font-medium">
                  <Upload className="w-4 h-4 text-slate-400" />
                  Restore Household Backup from JSON...
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updatePreferences({ darkMode: !preferences.darkMode });
                  setShowCommandPalette(false);
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm text-[#111827] dark:text-slate-200 hover:bg-[#F4F5F8] dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-3 font-medium">
                  {preferences.darkMode ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-400" />
                  )}
                  Toggle {preferences.darkMode ? 'Light' : 'Dark'} Mode
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
          <div className="bg-white dark:bg-[#131722] rounded-[24px] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] w-full max-w-2xl overflow-hidden border border-white/90 dark:border-slate-800">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em]">
                Workspace Settings
              </h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="p-1.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800 text-slate-500 hover:text-[#111827] dark:hover:text-slate-200 transition-colors"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row min-h-[390px]">
              <div className="sm:w-1/3 border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 p-4 flex sm:flex-col gap-1 bg-[#F8F9FB] dark:bg-slate-950/40 overflow-x-auto">
                {[
                  { id: 'profile' as SettingsTab, label: 'Profile & Tax', icon: User },
                  { id: 'notifications' as SettingsTab, label: 'Notifications', icon: Bell },
                  { id: 'security' as SettingsTab, label: 'Backup & Data', icon: Shield },
                  { id: 'appearance' as SettingsTab, label: 'Appearance', icon: Moon },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = settingsTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSettingsTab(tab.id)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium shrink-0 transition-colors ${
                        active
                          ? 'bg-[#111827] dark:bg-[#7C4DFF] text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-[#EAECEF] dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" /> {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="sm:w-2/3 p-6 overflow-y-auto">
                {settingsTab === 'profile' && (
                  <>
                    <h3 className="text-base font-heading font-bold text-slate-900 dark:text-white mb-4">
                      Household Profile
                    </h3>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Email Address
                        </label>
                        <input
                          type="email"
                          value={user.email || 'guest@finance.ai'}
                          disabled
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-500 rounded-xl outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Household / Family Name
                        </label>
                        <input
                          type="text"
                          value={profileHousehold}
                          onChange={(e) => setProfileHousehold(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Default Tax Rate (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            step={0.5}
                            value={profileTaxRate}
                            onChange={(e) => setProfileTaxRate(Number(e.target.value))}
                            className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={profileUseNet}
                              onChange={(e) => setProfileUseNet(e.target.checked)}
                              className="h-4 w-4 accent-indigo-600"
                            />
                            <span>Use Net (After-Tax)</span>
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Currency Preference
                        </label>
                        <select
                          value={profileCurrency}
                          onChange={(e) => setProfileCurrency(e.target.value as any)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                        >
                          <option value="CAD">CAD ($)</option>
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="GBP">GBP (£)</option>
                        </select>
                      </div>
                    </div>
                    <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleSaveProfile}
                        className="px-4 py-2 bg-[#111827] dark:bg-[#7C4DFF] text-white text-sm font-semibold rounded-xl hover:opacity-95 transition-opacity flex items-center gap-2"
                      >
                        {savedNotice ? <Check className="w-4 h-4" /> : null}
                        {savedNotice ? 'Saved!' : 'Save Changes'}
                      </button>
                    </div>
                  </>
                )}

                {settingsTab === 'notifications' && (
                  <div className="space-y-4">
                    <h3 className="text-base font-heading font-bold text-slate-900 dark:text-white mb-2">
                      Notification Preferences
                    </h3>
                    {[
                      {
                        key: 'rateAlerts' as const,
                        label: 'Mortgage Rate & Renewal Alerts',
                        desc: 'Notify when BoC rates shift or renewal is within 180 days',
                      },
                      {
                        key: 'budgetAlerts' as const,
                        label: 'Budget Threshold Alerts',
                        desc: 'Warn when category spending exceeds 80% of monthly limit',
                      },
                      {
                        key: 'weeklyDigest' as const,
                        label: 'Weekly Family Wealth Digest',
                        desc: 'Summary of net worth, upcoming bills, and debt progress',
                      },
                    ].map((item) => (
                      <label
                        key={item.key}
                        className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 cursor-pointer"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.desc}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={preferences.notifications[item.key]}
                          onChange={(e) =>
                            updatePreferences({
                              notifications: {
                                ...preferences.notifications,
                                [item.key]: e.target.checked,
                              },
                            })
                          }
                          className="mt-1 h-4 w-4 accent-indigo-600"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {settingsTab === 'security' && (
                  <div className="space-y-4">
                    <h3 className="text-base font-heading font-bold text-slate-900 dark:text-white mb-2">
                      Backup, Restore &amp; Storage
                    </h3>
                    <div className="p-4 rounded-xl bg-[#F4F6F9] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        Storage Mode:{' '}
                        {user.isAnonymous ? 'Guest Demo (Local Browser)' : 'Cloud Synced (Firebase)'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Export a complete JSON snapshot of all household accounts, bills, budgets,
                        and preferences, or restore an existing backup file at any time.
                      </p>
                      <div className="flex flex-wrap gap-2.5 mt-3.5">
                        <button
                          type="button"
                          onClick={handleExportBackup}
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                        >
                          <Download className="w-3.5 h-3.5" /> Download JSON Backup
                        </button>
                        <button
                          type="button"
                          onClick={() => restoreInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" /> Restore from JSON
                        </button>
                      </div>
                    </div>

                    {user.isAnonymous && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Reset Demo Data',
                            message: 'Reset all guest demo data back to sample defaults?',
                            confirmLabel: 'Reset Data',
                            tone: 'warning',
                          });
                          if (ok) {
                            resetGuestData();
                            setShowSettings(false);
                          }
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60 rounded-xl text-xs font-semibold hover:bg-amber-100 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data to Defaults
                      </button>
                    )}
                  </div>
                )}

                {settingsTab === 'appearance' && (
                  <div className="space-y-4">
                    <h3 className="text-base font-heading font-bold text-slate-900 dark:text-white mb-2">
                      Workspace Theme
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ darkMode: false })}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${
                          !preferences.darkMode
                            ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Sun className="w-5 h-5 text-amber-500 mb-2" />
                        <p className="text-sm font-semibold">Light SaaS (Default)</p>
                        <p className="text-xs text-slate-500">Crisp white cards on soft neutral canvas</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePreferences({ darkMode: true })}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${
                          preferences.darkMode
                            ? 'border-indigo-500 bg-indigo-950/40'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Moon className="w-5 h-5 text-indigo-400 mb-2" />
                        <p className="text-sm font-semibold">Midnight Dark</p>
                        <p className="text-xs text-slate-500">High-contrast dark workspace</p>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <FinanceProvider>
        <ConfirmProvider>
          <AppContent />
        </ConfirmProvider>
      </FinanceProvider>
    </AuthProvider>
  );
};

export default App;
