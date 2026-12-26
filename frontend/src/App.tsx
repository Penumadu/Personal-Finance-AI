import React, { useState, useEffect } from 'react';
import {
  Home,
  CreditCard,
  DollarSign,
  TrendingUp,
  Target,
  Settings,
  PieChart,
  X,
  User,
  Bell,
  Shield,
  Moon,
  Sun,
  LogOut,
  Lightbulb,
  PieChart as PieChartIcon,
  RotateCcw,
  Check,
  Search,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import LoginPage from './components/auth/LoginPage';
import MortgageAnalyzer from './components/MortgageAnalyzer';
import CreditCardOptimizer from './components/CreditCardOptimizer';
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

const AppContent: React.FC = () => {
  const { user, logout } = useAuth();
  const { preferences, updatePreferences, resetGuestData } = useFinance();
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

  const displayName = user.isAnonymous
    ? preferences.fullName || 'Guest User'
    : user.displayName || user.email?.split('@')[0] || 'User';

  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'FA';

  const navItems = [
    { id: 'dashboard' as Page, label: 'Dashboard', icon: Home },
    { id: 'summary' as Page, label: 'Family Summary', icon: FileText },
    { id: 'insights' as Page, label: 'AI Insights', icon: Lightbulb },
    { id: 'mortgage' as Page, label: 'Mortgage', icon: TrendingUp },
    { id: 'credit-card' as Page, label: 'Credit Cards', icon: CreditCard },
    { id: 'debt' as Page, label: 'Debt Payoff', icon: Target },
    { id: 'budget' as Page, label: 'Budget', icon: PieChartIcon },
    { id: 'investments' as Page, label: 'Investments', icon: PieChart },
    { id: 'income' as Page, label: 'Income', icon: DollarSign },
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
        return <CreditCardOptimizer />;
      case 'debt':
        return <DebtPayoffPlanner />;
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

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] font-sans text-slate-900 dark:text-slate-100 selection:bg-blue-200 dark:selection:bg-blue-900 transition-colors duration-200">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-slate-900 dark:bg-blue-600 rounded-lg flex items-center justify-center shadow-sm" aria-hidden="true">
                <DollarSign className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-heading font-bold text-slate-900 dark:text-white tracking-tight">FinanceAI</h1>
                  {user.isAnonymous && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60">
                      Demo
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tracking-wide">Family Wealth Platform</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setCommandQuery('');
                  setShowCommandPalette(true);
                }}
                aria-label="Open quick jump command palette"
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-100/90 dark:bg-slate-900 hover:bg-slate-200/70 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 rounded-lg transition-colors mr-1"
              >
                <Search className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>Quick jump...</span>
                <kbd className="px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded">
                  ⌘K
                </kbd>
              </button>
              <div className="hidden md:block text-right mr-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none">Signed in as</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{displayName}</p>
              </div>
              <button
                type="button"
                onClick={() => updatePreferences({ darkMode: !preferences.darkMode })}
                aria-label={preferences.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                title={preferences.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {preferences.darkMode ? <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileName(preferences.fullName);
                  setProfileHousehold(preferences.householdName);
                  setProfileTaxRate(preferences.effectiveTaxRate);
                  setProfileUseNet(preferences.useNetIncome);
                  setProfileCurrency(preferences.currency);
                  setShowSettings(true);
                }}
                aria-label="Open settings"
                className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                title="Settings"
              >
                <Settings className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="p-2 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                aria-label="Open profile and settings"
                className="h-8 w-8 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors"
                title="Profile & Settings"
              >
                {initials}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="flex max-w-7xl mx-auto">
        {/* Sidebar */}
        <nav className="w-64 hidden lg:flex flex-col justify-between py-8 pr-8 sticky top-16 h-[calc(100vh-4rem)]">
          <div className="space-y-6">
            <div>
              <p className="px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                Overview
              </p>
              <div className="space-y-1">
                {navItems.slice(0, 3).map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCurrentPage(item.id)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-left text-sm transition-all duration-150 group relative ${
                        active
                          ? 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold shadow-sm ring-1 ring-blue-200/60 dark:ring-blue-900/60'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-900/70 hover:text-slate-900 dark:hover:text-white font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                Wealth &amp; Debt
              </p>
              <div className="space-y-1">
                {navItems.slice(3).map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCurrentPage(item.id)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-left text-sm transition-all duration-150 group relative ${
                        active
                          ? 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold shadow-sm ring-1 ring-blue-200/60 dark:ring-blue-900/60'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-900/70 hover:text-slate-900 dark:hover:text-white font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {user.isAnonymous ? 'Guest Demo' : 'Cloud Synced'}
              </span>
              <span className={`w-2 h-2 rounded-full ${user.isAnonymous ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {user.isAnonymous
                ? 'Changes saved locally in browser.'
                : 'Portfolio synced via Firebase.'}
            </p>
          </div>
        </nav>

        {/* Mobile Navigation (Scrollable Bottom Bar) */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-gray-200 dark:border-slate-800 px-2 py-1.5 z-40 shadow-[0_-4px_10px_rgba(0,0,0,0.05)]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentPage(item.id)}
                  className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg shrink-0 transition-colors ${
                    currentPage === item.id ? 'text-blue-600 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/40' : 'text-gray-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Main Content */}
        <main className="flex-1 py-6 px-4 lg:py-8 lg:pr-4 overflow-hidden mb-20 lg:mb-0">
          <div className="w-full mx-auto">{renderPage()}</div>
        </main>
      </div>

      {/* Floating AI Advisor Chat */}
      <AIChatAssistant onNavigate={setCurrentPage} />

      {/* Command Palette (⌘K) */}
      {showCommandPalette && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-sm flex items-start justify-center pt-[15vh] p-4"
          onClick={() => setShowCommandPalette(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Jump to a page or action..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
              />
              <button
                onClick={() => setShowCommandPalette(false)}
                className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {navItems
                .filter((item) => item.label.toLowerCase().includes(commandQuery.toLowerCase()))
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setCurrentPage(item.id);
                        setShowCommandPalette(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                    >
                      <span className="flex items-center gap-3 font-medium">
                        <Icon className="w-4 h-4 text-slate-400" />
                        {item.label}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-50" />
                    </button>
                  );
                })}
              <button
                onClick={() => {
                  updatePreferences({ darkMode: !preferences.darkMode });
                  setShowCommandPalette(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-3 font-medium">
                  {preferences.darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-400" />}
                  Toggle {preferences.darkMode ? 'Light' : 'Dark'} Mode
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-xl font-heading font-semibold text-slate-800 dark:text-white">Settings</h2>
              <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row min-h-[380px]">
              <div className="sm:w-1/3 border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 p-4 flex sm:flex-col gap-1 bg-slate-50/50 dark:bg-slate-950/40 overflow-x-auto">
                {[
                  { id: 'profile' as SettingsTab, label: 'Profile', icon: User },
                  { id: 'notifications' as SettingsTab, label: 'Notifications', icon: Bell },
                  { id: 'security' as SettingsTab, label: 'Security', icon: Shield },
                  { id: 'appearance' as SettingsTab, label: 'Appearance', icon: Moon },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = settingsTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setSettingsTab(tab.id)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium shrink-0 transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                    <h3 className="text-lg font-medium text-slate-800 dark:text-white mb-4">Profile Information</h3>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                        <input
                          type="text"
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
                        <input
                          type="email"
                          value={user.email || 'guest@finance.ai'}
                          disabled
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-500 rounded-lg outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Household / Family Name</label>
                        <input
                          type="text"
                          value={profileHousehold}
                          onChange={(e) => setProfileHousehold(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Default Tax Rate (%)</label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={profileTaxRate}
                            onChange={(e) => setProfileTaxRate(Number(e.target.value))}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                          />
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={profileUseNet}
                              onChange={(e) => setProfileUseNet(e.target.checked)}
                              className="h-4 w-4 accent-blue-600"
                            />
                            <span>Use Net (After-Tax)</span>
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Currency Preference</label>
                        <select
                          value={profileCurrency}
                          onChange={(e) => setProfileCurrency(e.target.value as any)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                        >
                          <option value="CAD">CAD ($)</option>
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="GBP">GBP (£)</option>
                        </select>
                      </div>
                    </div>
                    <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
                      <button
                        onClick={handleSaveProfile}
                        className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                      >
                        {savedNotice ? <Check className="w-4 h-4" /> : null}
                        {savedNotice ? 'Saved!' : 'Save Changes'}
                      </button>
                    </div>
                  </>
                )}

                {settingsTab === 'notifications' && (
                  <div className="space-y-4">
                    <h3 className="text-lg font-medium text-slate-800 dark:text-white mb-2">Notification Preferences</h3>
                    {[
                      { key: 'rateAlerts' as const, label: 'Mortgage Rate Alerts', desc: 'Notify when market rates drop below your current rate' },
                      { key: 'budgetAlerts' as const, label: 'Budget Threshold Alerts', desc: 'Warn when category spending exceeds 80% of limit' },
                      { key: 'weeklyDigest' as const, label: 'Weekly Wealth Digest', desc: 'Summary of net worth and debt payoff progress' },
                    ].map((item) => (
                      <label key={item.key} className="flex items-start justify-between gap-4 p-3 rounded-xl border border-slate-100 dark:border-slate-800 cursor-pointer">
                        <div>
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{item.label}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={preferences.notifications[item.key]}
                          onChange={(e) =>
                            updatePreferences({
                              notifications: { ...preferences.notifications, [item.key]: e.target.checked },
                            })
                          }
                          className="mt-1 h-4 w-4 accent-blue-600"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {settingsTab === 'security' && (
                  <div className="space-y-4">
                    <h3 className="text-lg font-medium text-slate-800 dark:text-white mb-2">Security & Data</h3>
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        Account Mode: {user.isAnonymous ? 'Guest Demo (Local Storage)' : 'Authenticated (Firebase)'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {user.isAnonymous
                          ? 'Your demo changes are saved locally in this browser.'
                          : 'Your financial data is synced securely with your Firebase account.'}
                      </p>
                    </div>
                    {user.isAnonymous && (
                      <button
                        onClick={() => {
                          if (confirm('Reset all guest demo data back to sample defaults?')) {
                            resetGuestData();
                            setShowSettings(false);
                          }
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-sm font-medium hover:bg-amber-100 transition-colors"
                      >
                        <RotateCcw className="w-4 h-4" /> Reset Demo Data to Defaults
                      </button>
                    )}
                  </div>
                )}

                {settingsTab === 'appearance' && (
                  <div className="space-y-4">
                    <h3 className="text-lg font-medium text-slate-800 dark:text-white mb-2">Appearance</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        onClick={() => updatePreferences({ darkMode: false })}
                        className={`p-4 rounded-xl border-2 text-left transition-all ${
                          !preferences.darkMode ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Sun className="w-5 h-5 text-amber-500 mb-2" />
                        <p className="text-sm font-semibold">Light Mode</p>
                        <p className="text-xs text-slate-500">Clean, bright interface</p>
                      </button>
                      <button
                        onClick={() => updatePreferences({ darkMode: true })}
                        className={`p-4 rounded-xl border-2 text-left transition-all ${
                          preferences.darkMode ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Moon className="w-5 h-5 text-indigo-400 mb-2" />
                        <p className="text-sm font-semibold">Dark Mode</p>
                        <p className="text-xs text-slate-500">Easy on the eyes at night</p>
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
        <AppContent />
      </FinanceProvider>
    </AuthProvider>
  );
};

export default App;
