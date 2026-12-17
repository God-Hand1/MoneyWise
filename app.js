/* ==========================================================================
   MoneyWise - pocket money and savings tracker
   The whole app lives in this one file, so there is nothing to install or build.

   How it works, in short:
   The saved data sits in the browser (localStorage). Whenever the data changes
   we save it, work out the numbers again, and redraw the screen that is open.
   Five screens exist, and only one is shown at a time. The optional coach sends
   a summary and a capped snapshot of the numbers to a Cloudflare Worker and
   shows the reply. When that request fails, the same numbers answer offline.

   Sections:
     1.  Settings and fixed lists
     2.  Date helpers
     3.  Money helpers
     4.  Text and other small helpers
     5.  Checking one entry
     6.  Totals, goal, budget and streaks
     7.  Alerts
     8.  Filtering the history
     9.  Coach text (summary, context, offline answers)
     10. Loading, saving and backups
     11. Page state
     12. Shared screen helpers (toast, theme, dialogs, navigation)
     13. Welcome screen and guided tour
     14. Home screen
     15. History screen
     16. Goal screen
     17. Add / edit entry dialog
     18. AI coach screen
     19. Settings screen
     20. Event listeners and start-up
   ========================================================================== */
'use strict';

// Everything is wrapped in one function so the helper names stay private
// and do not clash with anything else on the page.
(function () {
  // =========================================================================
  // 1. Settings and fixed lists
  // =========================================================================
  const STORAGE_KEY = 'moneywise-state-v1';
  const ONBOARDING_KEY = 'moneywise-onboarding-v1';
  const COACH_CHATS_KEY = 'moneywise-coach-chats-v1';
  const COACH_URL = 'https://studysprint-coach.yt0622673.workers.dev/';

  const MAX_SUMMARY_CHARS = 1500;
  const MAX_QUESTION_CHARS = 500;
  const MAX_CHAT_TURNS = 8;
  const MAX_CHAT_MESSAGES = 20;
  const MAX_SAVED_COACH_CHATS = 20;
  const MAX_COACH_MESSAGE_CHARS = 3000;
  const LONG_PRESS_MS = 500;
  const MAX_CONTEXT_JSON_CHARS = 14000;
  const MAX_COACH_BODY_BYTES = 30000;
  const MAX_CONTEXT_ENTRIES = 120;
  const MAX_HISTORY_ITEM_CHARS = 800;
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB

  const VIEWS = ['home', 'history', 'goal', 'coach', 'settings'];

  // The tour visits each tab first, then the important control inside it.
  // Every step names the screen to open and the element to light up.
  const TOUR_STEPS = [
    {
      view: 'home',
      target: '.app-bottom-nav',
      title: 'Your five tabs',
      text: 'The tab bar is your map: Home, History, Goal, Coach and Settings. A lit icon shows where you are. We will visit each one together.',
    },
    {
      view: 'home',
      target: '.nav-tab[data-nav="home"]',
      title: 'Home tab',
      text: 'Your dashboard. Check your balance, money in and out, savings progress and recent entries at a glance.',
    },
    {
      view: 'home',
      target: '[data-tour="home-overview"]',
      title: 'Your money at a glance',
      text: 'Your current balance, money received, money spent and savings progress are all here the moment you open the app.',
    },
    {
      view: 'home',
      target: '[data-tour="quick-actions"]',
      title: 'Log money in seconds',
      text: 'Use Add Entry or Money In to record pocket money and expenses. Every entry is checked before it is saved.',
    },
    {
      view: 'home',
      target: '#alertsToggleBtn',
      cardBelow: '[data-tour="quick-actions"]',
      title: 'Smart alerts',
      text: 'The bell shows your daily savings pace, biggest spending category, budget warnings and no-spend streak.',
    },
    {
      view: 'history',
      target: '.nav-tab[data-nav="history"]',
      title: 'History tab',
      text: 'Every entry you have saved, newest first. Add, search, filter, edit or delete a record from here.',
    },
    {
      view: 'history',
      target: '#historyAddBtn',
      title: 'Add from History',
      text: 'Tap Add to log money in or out without leaving the list. The new entry appears saved at the top.',
    },
    {
      view: 'history',
      target: '#searchInput',
      title: 'Find any entry',
      text: 'Search notes, categories or amounts. Matches update as you type.',
    },
    {
      view: 'history',
      target: '[data-tour="history-filters"]',
      title: 'Filter the list',
      text: 'The pills show money in, money out or the last seven days. Filters opens category and date range options.',
    },
    {
      view: 'goal',
      target: '.nav-tab[data-nav="goal"]',
      title: 'Goal tab',
      text: 'Set what you are saving for and by when. Add a monthly spending limit to get warned before you overspend.',
    },
    {
      view: 'goal',
      target: '#goalVisualCard',
      title: 'Set your savings goal',
      text: 'Name what you are saving for, add a target amount and date, then save. Progress appears here as you log money in.',
    },
    {
      view: 'goal',
      target: '[data-tour="goal-budget"]',
      title: 'Monthly spending budget',
      text: 'Set a monthly limit so the app warns you before you overspend. The panel shows how much you can still spend this month.',
    },
    {
      view: 'coach',
      target: '.nav-tab[data-nav="coach"]',
      title: 'Coach tab',
      text: 'Ask for practical money advice built from your own numbers, with a local tip if the service is offline.',
    },
    {
      view: 'coach',
      target: '[data-tour="coach-hero"]',
      title: 'Ask the money coach',
      text: 'Ask any personal finance question using your live MoneyWise data, or tap for a full money review.',
    },
    {
      view: 'settings',
      target: '.nav-tab[data-nav="settings"]',
      title: 'Settings tab',
      text: 'Change the theme, manage alerts and backups, or replay this tour from here.',
    },
    {
      view: 'settings',
      target: '[data-tour="settings-theme"]',
      title: 'Pick your theme',
      text: 'Choose Light, Dark or Auto. Auto follows your device setting.',
    },
    {
      view: 'settings',
      target: '[data-tour="settings-preferences"]',
      title: 'Make it yours',
      text: 'Turn the alert count badge on or off, and replay this walkthrough whenever you want a refresher.',
    },
    {
      view: 'settings',
      target: '[data-tour="settings-data"]',
      title: 'Your data, in your hands',
      text: 'Export a JSON backup or import one on another device. You can also load sample data, or clear everything for good.',
    },
  ];

  // Work out where a tour target should sit so the explanation card never
  // covers it. Both must fit between the header and the bottom tab bar.
  // Returns null when the target is already in a good spot.
  function getTourTargetTop({ targetTop, targetHeight, cardHeight, safeTop, safeBottom, scrollY }) {
    const gap = 10;
    const bandHeight = safeBottom - safeTop;

    // Normal case: the target and the card fit side by side in the band.
    if (targetHeight + gap + cardHeight <= bandHeight) {
      const targetVisible = targetTop >= safeTop && targetTop + targetHeight <= safeBottom;
      const roomBelow = safeBottom - (targetTop + targetHeight + gap);
      const roomAbove = targetTop - gap - safeTop;
      if (targetVisible && (roomBelow >= cardHeight || roomAbove >= cardHeight)) return null;
      return safeTop;
    }

    // The card alone must fit in the band.
    if (cardHeight + gap >= bandHeight) return null;

    // Tall target: put the card above it and push the target down a little.
    const cardAboveTargetTop = safeTop + cardHeight + gap;
    const moveDownBy = cardAboveTargetTop - targetTop;
    const canMoveTargetDown = moveDownBy <= 0 || moveDownBy <= scrollY;
    if (canMoveTargetDown) return cardAboveTargetTop;

    // No room to move down, so keep the card below the target instead.
    return safeBottom - cardHeight - gap - targetHeight;
  }

  const EXPENSE_CATEGORIES = ['Food & Snacks', 'Travel', 'Books', 'Entertainment', 'Other'];
  const INCOME_CATEGORIES = ['Pocket Money', 'Allowance / Gift', 'Part-time / Reward', 'Other'];

  // One place for each category's chart color and soft badge tint.
  const CATEGORY_STYLES = {
    'Food & Snacks': { color: '#EF4444', tint: 'tint-rose' },
    Travel: { color: '#F59E0B', tint: 'tint-amber' },
    Books: { color: '#3B82F6', tint: 'tint-blue' },
    Entertainment: { color: '#8B5CF6', tint: 'tint-purple' },
    'Pocket Money': { color: '#10B981', tint: 'tint-green' },
    'Allowance / Gift': { color: '#14B8A6', tint: 'tint-teal' },
    'Part-time / Reward': { color: '#6366F1', tint: 'tint-indigo' },
    Other: { color: '#6B7280', tint: 'tint-slate' },
  };

  const DEFAULT_CATEGORY_STYLE = { color: '#0F766E', tint: 'tint-teal' };

  function categoryStyle(category) {
    return CATEGORY_STYLES[category] || DEFAULT_CATEGORY_STYLE;
  }

  // =========================================================================
  // 2. Date helpers
  // =========================================================================
  // Turn a Date into "YYYY-MM-DD" using the device's own time zone.
  function toISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function getTodayISO() {
    return toISODate(new Date());
  }

  // Read "YYYY-MM-DD". "2026-02-30" looks like a date but is not a real day,
  // so we build a Date and check that every part stayed the same.
  function parseISODate(text) {
    if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;

    const parts = text.split('-').map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }

    const date = new Date(year, month - 1, day);
    const isRealDate =
      date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return isRealDate ? date : null;
  }

  function isValidCalendarDate(text) {
    return parseISODate(text) !== null;
  }

  function addDays(isoDate, days) {
    const date = parseISODate(isoDate);
    if (!date) return getTodayISO();
    date.setDate(date.getDate() + days);
    return toISODate(date);
  }

  // Count calendar days between two dates. Rounding keeps a daylight-saving
  // day (which is 23 or 25 hours long) counted as one day.
  function daysBetween(fromISO, toISO) {
    const from = parseISODate(fromISO);
    const to = parseISODate(toISO);
    if (!from || !to) return 0;
    return Math.round((to.getTime() - from.getTime()) / 86400000);
  }

  function formatDate(isoDate) {
    const date = parseISODate(isoDate);
    if (!date) return '';
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // "2026-12" becomes "December 2026" for text we show on screen.
  function formatMonth(isoMonth) {
    const date = parseISODate(`${isoMonth}-01`);
    if (!date) return isoMonth;
    return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  function formatRelativeDate(isoDate, today = getTodayISO()) {
    if (!isValidCalendarDate(isoDate)) return '';

    const diff = daysBetween(isoDate, today);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff === -1) return 'Tomorrow';
    if (diff > 1 && diff < 7) return `${diff} days ago`;
    return formatDate(isoDate);
  }

  // Write "1 entry" or "2 entries" correctly for any count.
  function formatCount(count, singular, plural) {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  function formatDays(days) {
    return formatCount(days, 'day', 'days');
  }

  // =========================================================================
  // 3. Money helpers
  // =========================================================================
  // Keep money at two decimal places so 0.1 + 0.2 never shows 0.30000000004.
  function roundMoney(value) {
    if (!Number.isFinite(value)) return 0;
    const rounded = Math.round(value * 100) / 100;
    return rounded === 0 ? 0 : rounded; // turns -0 into 0
  }

  function formatRupees(amount, alwaysShowDecimals = false) {
    const safe = roundMoney(amount);
    const minusSign = safe < 0 ? '-' : '';
    const abs = Math.abs(safe);
    const hasPaise = abs % 1 !== 0;
    const decimals = alwaysShowDecimals || hasPaise ? 2 : 0;

    const text = abs.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: 2,
    });
    return `${minusSign}₹${text}`;
  }

  function formatRupeesFull(amount) {
    return formatRupees(amount, true);
  }

  // Returns 0 for anything that is not a positive amount we can store exactly.
  function parsePositiveRupees(rawValue) {
    let number = 0;

    if (typeof rawValue === 'number') {
      number = rawValue;
    } else if (typeof rawValue === 'string') {
      // Accept plain rupee text only, so "0x10" and "1e3" are not treated as money.
      const text = rawValue.trim();
      if (!/^\+?(?:\d+\.?\d*|\.\d+)$/.test(text)) return 0;
      number = Number(text);
    } else {
      return 0;
    }

    if (!Number.isFinite(number) || number <= 0) return 0;

    const paise = Math.round(number * 100);
    if (!Number.isSafeInteger(paise) || paise <= 0) return 0;
    return paise / 100;
  }

  // =========================================================================
  // 4. Text and other small helpers
  // =========================================================================
  function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function cleanText(value, maxLength = 120) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maxLength);
  }

  function newEntryId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `mw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // A future date means "planned", so it must not move today's balance.
  function isPastOrTodayEntry(entry, today) {
    return isValidCalendarDate(entry.date) && entry.date <= today;
  }

  function prefersReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // Newest date first. Two entries on the same day fall back to the order
  // they were created in.
  function sortNewestFirst(first, second) {
    if (second.date !== first.date) return second.date.localeCompare(first.date);
    return (second.createdAt || '').localeCompare(first.createdAt || '');
  }

  function sortOldestFirst(first, second) {
    if (first.date !== second.date) return first.date.localeCompare(second.date);
    return (first.createdAt || '').localeCompare(second.createdAt || '');
  }

  // =========================================================================
  // 5. Checking one entry
  // =========================================================================
  // Returns { ok: true, value } when the entry is good,
  // or { ok: false, error } with a message we can show on screen.
  function validateEntryInput(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: 'Choose Money In or Money Out.' };
    }

    const type = input.type === 'in' || input.type === 'out' ? input.type : null;
    if (!type) return { ok: false, error: 'Choose Money In or Money Out.' };

    const amount = parsePositiveRupees(input.amount);
    if (!amount) return { ok: false, error: 'Enter a positive amount greater than ₹0.' };

    const category = cleanText(input.category, 40);
    if (!category) return { ok: false, error: 'Select or enter a category.' };

    const date = typeof input.date === 'string' ? input.date.trim() : '';
    if (!isValidCalendarDate(date)) return { ok: false, error: 'Enter a valid calendar date.' };

    return {
      ok: true,
      value: { type, amount, category, date, note: cleanText(input.note, 120) },
    };
  }

  // =========================================================================
  // 6. Totals, goal, budget and streaks
  // =========================================================================
  function goalTarget(goal) {
    return goal && Number.isFinite(goal.targetAmount) ? Math.max(0, goal.targetAmount) : 0;
  }

  // Percentage with one decimal place. Normal progress stops at 99.9%
  // until the target is fully reached.
  function calcPercent(part, total, allowOver100 = false) {
    if (total <= 0) return 0;
    // Multiply before dividing so exact halves like 50.05% do not round down.
    const percent = Math.round((part * 1000) / total) / 10;
    if (part >= total) return allowOver100 ? percent : 100;
    return Math.min(99.9, percent);
  }

  function computeTotals(entries, goal, today = getTodayISO()) {
    let received = 0;
    let spent = 0;

    for (const entry of entries) {
      if (!isPastOrTodayEntry(entry, today)) continue;
      if (entry.type === 'in') received += entry.amount;
      else if (entry.type === 'out') spent += entry.amount;
    }

    received = roundMoney(received);
    spent = roundMoney(spent);
    const balance = roundMoney(received - spent);
    const savedTowardGoal = Math.max(0, balance);
    const targetAmount = goalTarget(goal);

    return {
      received,
      spent,
      balance,
      savedTowardGoal,
      goalProgressPct: calcPercent(savedTowardGoal, targetAmount),
    };
  }

  function getGoalMetrics(goal, savedTowardGoal, today = getTodayISO()) {
    const targetAmount = goalTarget(goal);
    const hasGoal = targetAmount > 0;
    const hasGoalDate = Boolean(hasGoal && isValidCalendarDate(goal.targetDate));

    let remaining = 0;
    if (hasGoal) {
      remaining = Math.max(0, roundMoney(targetAmount - savedTowardGoal));
    }

    let daysLeft = 0;
    if (hasGoalDate) {
      daysLeft = daysBetween(today, goal.targetDate);
    }

    let dailyNeeded = 0;
    if (hasGoalDate && daysLeft > 0 && remaining > 0) {
      dailyNeeded = Math.ceil(remaining / daysLeft);
    }

    const reached = hasGoal && remaining === 0;
    let status = 'none';
    if (hasGoal) {
      if (reached) status = 'reached';
      else if (!hasGoalDate) status = 'no-date';
      else if (daysLeft > 0) status = 'future';
      else if (daysLeft === 0) status = 'today';
      else status = 'overdue';
    }

    return { hasGoal, hasGoalDate, targetAmount, remaining, daysLeft, dailyNeeded, reached, status };
  }

  // Small shares (like 33.3% three times) can add up to 99% or 101%.
  // This hands the missing points to the biggest remainders so they total 100.
  function assignWholePercentages(items, totalSpent) {
    let totalPercent = 0;
    const remainders = [];

    for (let index = 0; index < items.length; index += 1) {
      const exact = (items[index].amount / totalSpent) * 100;
      const whole = Math.floor(exact);
      items[index].percentage = whole;
      totalPercent += whole;
      remainders.push({ item: items[index], remainder: exact - whole, position: index });
    }

    remainders.sort((first, second) => {
      if (second.remainder !== first.remainder) return second.remainder - first.remainder;
      if (second.item.amount !== first.item.amount) return second.item.amount - first.item.amount;
      return first.position - second.position;
    });

    const leftoverPoints = 100 - totalPercent;
    for (let step = 0; step < leftoverPoints && step < remainders.length; step += 1) {
      remainders[step].item.percentage += 1;
    }
  }

  // One total per category for money in or money out.
  function computeBreakdownByType(entries, today = getTodayISO(), entryType = 'out') {
    const totals = new Map();
    let totalAmount = 0;

    for (const entry of entries) {
      if (entry.type !== entryType || !isPastOrTodayEntry(entry, today)) continue;
      totalAmount += entry.amount;
      totals.set(entry.category, (totals.get(entry.category) || 0) + entry.amount);
    }

    const items = [];
    for (const [category, amount] of totals) {
      items.push({
        category,
        amount: roundMoney(amount),
        color: categoryStyle(category).color,
      });
    }
    items.sort((first, second) => second.amount - first.amount);

    if (items.length === 0 || totalAmount <= 0) return { total: 0, items: [] };

    assignWholePercentages(items, totalAmount);
    return { total: roundMoney(totalAmount), items };
  }

  function computeCategoryBreakdown(entries, today = getTodayISO()) {
    const result = computeBreakdownByType(entries, today, 'out');
    return { totalSpent: result.total, items: result.items };
  }

  // Dates used by the streak and inactivity alerts. Future entries are ignored.
  function getEntryDates(entries, today = getTodayISO()) {
    let earliestDate = null;
    let latestPastDate = null;
    let lastExpenseDate = null;

    for (const entry of entries) {
      if (!isPastOrTodayEntry(entry, today)) continue;
      if (!earliestDate || entry.date < earliestDate) earliestDate = entry.date;
      if (!latestPastDate || entry.date > latestPastDate) latestPastDate = entry.date;
      if (entry.type === 'out' && (!lastExpenseDate || entry.date > lastExpenseDate)) {
        lastExpenseDate = entry.date;
      }
    }

    return { earliestDate, latestPastDate, lastExpenseDate };
  }

  function computeNoSpendStreak(entries, today = getTodayISO()) {
    if (!entries.length) return 0;

    const { earliestDate, lastExpenseDate } = getEntryDates(entries, today);
    if (!earliestDate) return 0;
    if (lastExpenseDate) return daysBetween(lastExpenseDate, today);
    return daysBetween(earliestDate, today) + 1;
  }

  function computeMonthlySpending(entries, today = getTodayISO()) {
    const month = today.slice(0, 7);
    let spent = 0;

    for (const entry of entries) {
      if (entry.type !== 'out' || !isPastOrTodayEntry(entry, today)) continue;
      if (entry.date.startsWith(month)) spent += entry.amount;
    }
    return roundMoney(spent);
  }

  function getBudgetStatus(entries, monthlyBudget, today = getTodayISO()) {
    const limit = Number.isFinite(monthlyBudget) && monthlyBudget > 0 ? monthlyBudget : 0;
    const spent = computeMonthlySpending(entries, today);

    if (!limit) {
      return { hasBudget: false, limit: 0, spent, pct: 0, remaining: 0, overBy: 0, state: 'none' };
    }

    const pct = calcPercent(spent, limit, true);
    let state = 'ok';
    if (spent > limit) state = 'over';
    else if (pct >= 80) state = 'warn';

    return {
      hasBudget: true,
      limit,
      spent,
      pct,
      remaining: Math.max(0, roundMoney(limit - spent)),
      overBy: spent > limit ? roundMoney(spent - limit) : 0,
      state,
    };
  }

  // These five numbers power the dashboard, goal screen, alerts and coach.
  // Calculate them in one named place instead of repeating the same lines.
  function getMoneySnapshot(appState, today = getTodayISO()) {
    const entries = Array.isArray(appState.entries) ? appState.entries : [];
    const goal = appState.goal || {};
    const totals = computeTotals(entries, goal, today);
    const goalInfo = getGoalMetrics(goal, totals.savedTowardGoal, today);
    const breakdown = computeCategoryBreakdown(entries, today);
    const budget = getBudgetStatus(entries, appState.monthlyBudget, today);
    const streak = computeNoSpendStreak(entries, today);

    return { totals, goalInfo, breakdown, budget, streak };
  }

  // =========================================================================
  // 7. Alerts
  // =========================================================================
  function buildGoalAlert(goalInfo, savedTowardGoal, goalName) {
    if (goalInfo.status === 'none') {
      return {
        tone: 'info',
        text: 'Set a savings goal amount and target date to get your daily savings plan.',
      };
    }
    if (goalInfo.status === 'reached') {
      return {
        tone: 'success',
        text: `Goal reached! You saved ${formatRupees(savedTowardGoal)} for ${goalName}.`,
      };
    }
    if (goalInfo.status === 'no-date') {
      return {
        tone: 'info',
        text: `Set a target date for ${goalName} to calculate your daily savings plan (${formatRupees(goalInfo.remaining)} needed).`,
      };
    }
    if (goalInfo.status === 'future') {
      return {
        tone: 'info',
        text: `Save ${formatRupees(goalInfo.dailyNeeded)} a day to reach your goal in ${formatDays(goalInfo.daysLeft)}.`,
      };
    }
    if (goalInfo.status === 'today') {
      return {
        tone: 'warn',
        text: `Your target date is today: ${formatRupees(goalInfo.remaining)} still needed for ${goalName}.`,
      };
    }
    return {
      tone: 'danger',
      text: `Target date passed ${formatDays(Math.abs(goalInfo.daysLeft))} ago; ${formatRupees(goalInfo.remaining)} still needed for ${goalName}.`,
    };
  }

  function buildCategoryAlert(breakdown) {
    if (breakdown.items.length === 0) {
      return {
        tone: 'info',
        text: 'No expenses logged yet. Record your spending to see category percentages.',
      };
    }

    const top = breakdown.items[0];
    const verb = top.category.endsWith('s') ? 'are' : 'is';
    const tone = top.percentage >= 45 ? 'warn' : 'info';
    return {
      tone,
      text: `${top.category} ${verb} ${top.percentage}% of your spending (${formatRupees(top.amount)}).`,
    };
  }

  function buildBudgetAlert(budget) {
    if (budget.state === 'over') {
      return {
        tone: 'danger',
        text: `Monthly budget exceeded: spent ${formatRupees(budget.spent)} of ${formatRupees(budget.limit)} (${budget.pct}%).`,
      };
    }
    if (budget.state === 'warn') {
      return {
        tone: 'warn',
        text: `Monthly budget warning: ${formatRupees(budget.remaining)} remaining (${budget.pct}% used).`,
      };
    }
    return null;
  }

  function buildActivityAlert(latestPastDate, streak, today) {
    if (!latestPastDate) return null;

    const inactiveDays = daysBetween(latestPastDate, today);
    if (inactiveDays >= 3) {
      return {
        tone: 'warn',
        text: `No entries logged for ${inactiveDays} days. Add recent pocket money or expenses.`,
      };
    }
    if (streak >= 2) {
      return {
        tone: 'success',
        text: `${streak}-day no-spend streak! Keep protecting your savings.`,
      };
    }
    return null;
  }

  function computeSmartAlerts(entries, goal, monthlyBudget, today = getTodayISO()) {
    const { totals, goalInfo, breakdown, budget, streak } = getMoneySnapshot({ entries, goal, monthlyBudget }, today);
    const { latestPastDate } = getEntryDates(entries, today);
    const goalName = goal && goal.title ? goal.title : 'your goal';

    const alerts = [
      buildGoalAlert(goalInfo, totals.savedTowardGoal, goalName),
      buildCategoryAlert(breakdown),
    ];

    const budgetAlert = buildBudgetAlert(budget);
    if (budgetAlert) alerts.push(budgetAlert);

    const activityAlert = buildActivityAlert(latestPastDate, streak, today);
    if (activityAlert) alerts.push(activityAlert);

    return alerts;
  }

  // =========================================================================
  // 8. Filtering the history
  // =========================================================================
  function entryMatchesFilters(entry, activeFilters, weekStart, today, query) {
    if (activeFilters.type && activeFilters.type !== 'all' && entry.type !== activeFilters.type) {
      return false;
    }
    if (activeFilters.category && activeFilters.category !== 'all' && entry.category !== activeFilters.category) {
      return false;
    }
    if (activeFilters.thisWeek && (entry.date < weekStart || entry.date > today)) {
      return false;
    }
    if (isValidCalendarDate(activeFilters.fromDate) && entry.date < activeFilters.fromDate) {
      return false;
    }
    if (isValidCalendarDate(activeFilters.toDate) && entry.date > activeFilters.toDate) {
      return false;
    }
    if (query) {
      const categoryText = entry.category || '';
      const noteText = entry.note || '';
      const searchText = `${categoryText} ${noteText} ${entry.amount} ${formatRupees(entry.amount)}`.toLowerCase();
      if (!searchText.includes(query)) return false;
    }
    return true;
  }

  function filterEntries(entries, activeFilters, today = getTodayISO()) {
    const query = cleanText(activeFilters.search, 80).toLowerCase();
    const weekStart = addDays(today, -6); // today plus the previous 6 days
    return entries
      .filter((entry) => entryMatchesFilters(entry, activeFilters, weekStart, today, query))
      .sort(sortNewestFirst);
  }

  // Home shows money that has already happened. Future plans stay in History.
  function getRecentEntries(entries, today = getTodayISO()) {
    return entries
      .filter((entry) => isPastOrTodayEntry(entry, today))
      .sort(sortNewestFirst)
      .slice(0, 5);
  }

  function getMilestonesList(totals, streak) {
    return [
      { label: 'First Savings (> ₹0)', unlocked: totals.savedTowardGoal > 0 },
      { label: '25% Goal Milestone', unlocked: totals.goalProgressPct >= 25 },
      { label: 'Halfway (50% Goal)', unlocked: totals.goalProgressPct >= 50 },
      { label: '100% Goal Reached', unlocked: totals.goalProgressPct >= 100 },
      { label: '3-Day No-Spend Streak', unlocked: streak >= 3 },
      { label: '7-Day No-Spend Streak', unlocked: streak >= 7 },
    ];
  }

  function computeThisWeekTotals(entries, today = getTodayISO()) {
    const startDate = addDays(today, -6);
    let received = 0;
    let spent = 0;
    let entryCount = 0;

    for (const entry of entries) {
      if (entry.date < startDate || entry.date > today) continue;
      entryCount += 1;
      if (entry.type === 'in') received += entry.amount;
      else if (entry.type === 'out') spent += entry.amount;
    }

    return {
      startDate,
      endDate: today,
      received: roundMoney(received),
      spent: roundMoney(spent),
      entryCount,
    };
  }

  // =========================================================================
  // 9. Coach text (summary, context, offline answers)
  // =========================================================================
  function describeGoalForCoach(appState, totals, goalInfo) {
    if (!goalInfo.hasGoal) return 'No savings goal set.';

    let timing = 'target date not set';
    if (goalInfo.status === 'reached') timing = 'goal reached';
    else if (goalInfo.status === 'future') timing = `${formatDays(goalInfo.daysLeft)} remaining`;
    else if (goalInfo.status === 'today') timing = 'due today';
    else if (goalInfo.status === 'overdue') timing = `${formatDays(Math.abs(goalInfo.daysLeft))} overdue`;

    const title = appState.goal.title || 'Savings Goal';
    return `Goal "${title}": ${formatRupees(totals.savedTowardGoal)}/${formatRupees(goalInfo.targetAmount)} (${totals.goalProgressPct}%), ${formatRupees(goalInfo.remaining)} left, ${timing}.`;
  }

  // One short paragraph about the money. This is the fallback text the Worker
  // uses when it cannot fit the full context. It leaves the entry count out
  // because the screen already shows one shared count in the header.
  function buildCoachSummary(appState, today = getTodayISO()) {
    const { totals, goalInfo, breakdown, budget, streak } = getMoneySnapshot(appState, today);

    let topCategory = 'None yet';
    if (breakdown.items.length > 0) {
      topCategory = `${breakdown.items[0].category} (${breakdown.items[0].percentage}%)`;
    }

    let budgetText = 'Monthly budget: not set';
    if (budget.hasBudget) {
      budgetText = `Monthly budget: ${formatRupees(budget.spent)}/${formatRupees(budget.limit)}`;
    }

    const summary = [
      'Student money summary:',
      `Received ${formatRupees(totals.received)}, spent ${formatRupees(totals.spent)}, balance ${formatRupees(totals.balance)}.`,
      `Top spending category: ${topCategory}.`,
      describeGoalForCoach(appState, totals, goalInfo),
      `${budgetText}. No-spend streak: ${formatDays(streak)}.`,
    ].join(' ');

    return summary.slice(0, MAX_SUMMARY_CHARS);
  }

  // Everything the coach is allowed to see, in one object.
  function buildCoachContext(appState, today = getTodayISO()) {
    const entries = Array.isArray(appState.entries) ? appState.entries : [];
    const goalData = appState.goal || {};
    const { totals, goalInfo, breakdown, budget, streak } = getMoneySnapshot(appState, today);
    const income = computeBreakdownByType(entries, today, 'in');
    const alerts = computeSmartAlerts(entries, goalData, appState.monthlyBudget, today);
    const milestones = getMilestonesList(totals, streak);
    const thisWeek = computeThisWeekTotals(entries, today);

    let pastEntryCount = 0;
    let futureEntryCount = 0;
    for (const entry of entries) {
      if (isPastOrTodayEntry(entry, today)) pastEntryCount += 1;
      else futureEntryCount += 1;
    }

    const sortedEntries = [...entries].sort(sortNewestFirst);
    const mappedEntries = sortedEntries.slice(0, MAX_CONTEXT_ENTRIES).map((entry) => ({
      date: entry.date,
      type: entry.type,
      amount: entry.amount,
      category: entry.category,
      note: entry.note || '',
      upcoming: !isPastOrTodayEntry(entry, today),
    }));

    const context = {
      today,
      totals: {
        received: totals.received,
        spent: totals.spent,
        balance: totals.balance,
        savedTowardGoal: totals.savedTowardGoal,
        goalProgressPct: totals.goalProgressPct,
        pastEntryCount,
        futureEntryCount,
        totalEntryCount: entries.length,
      },
      goal: {
        hasGoal: goalInfo.hasGoal,
        title: goalData.title || '',
        targetAmount: goalInfo.targetAmount,
        targetDate: goalData.targetDate || '',
        remaining: goalInfo.remaining,
        daysLeft: goalInfo.daysLeft,
        dailyNeeded: goalInfo.dailyNeeded,
        status: goalInfo.status,
      },
      monthlyBudget: {
        hasBudget: budget.hasBudget,
        month: today.slice(0, 7),
        limit: budget.limit,
        spent: budget.spent,
        remaining: budget.remaining,
        overBy: budget.overBy,
        pct: budget.pct,
        status: budget.state,
      },
      streakDays: streak,
      milestones,
      smartAlerts: alerts.map((alert) => alert.text),
      spendingByCategory: breakdown.items.map((item) => ({
        category: item.category,
        amount: item.amount,
        pct: item.percentage,
      })),
      incomeByCategory: income.items.map((item) => ({
        category: item.category,
        amount: item.amount,
        pct: item.percentage,
      })),
      thisWeek,
      entries: mappedEntries,
      omittedOlderEntries: Math.max(0, sortedEntries.length - mappedEntries.length),
    };

    // Drop the oldest entries first, then the smallest categories, so the
    // whole snapshot always stays under the request size limit.
    while (JSON.stringify(context).length > MAX_CONTEXT_JSON_CHARS) {
      if (context.entries.length > 0) {
        context.entries.pop();
        context.omittedOlderEntries += 1;
      } else if (context.spendingByCategory.length > 1) {
        context.spendingByCategory.pop();
      } else if (context.incomeByCategory.length > 1) {
        context.incomeByCategory.pop();
      } else {
        break;
      }
    }

    return context;
  }

  function buildCoachPayload(appState, question, chatHistory = [], today = getTodayISO()) {
    const cleanQuestion = cleanText(question, MAX_QUESTION_CHARS);
    const recentHistory = [];
    const recentTurns = Array.isArray(chatHistory) ? chatHistory.slice(-MAX_CHAT_TURNS) : [];

    for (const message of recentTurns) {
      if (!message || (message.role !== 'user' && message.role !== 'assistant')) continue;
      const content = cleanText(message.text || message.content, MAX_HISTORY_ITEM_CHARS);
      if (content) recentHistory.push({ role: message.role, content });
    }

    const payload = {
      question: cleanQuestion,
      summary: buildCoachSummary(appState, today),
      context: buildCoachContext(appState, today),
      history: recentHistory,
    };

    // The worker rejects bodies over 32 KB. Count real UTF-8 bytes because a
    // rupee sign or emoji takes more than one byte, then trim until it fits.
    const encoder = new TextEncoder();
    while (encoder.encode(JSON.stringify(payload)).byteLength > MAX_COACH_BODY_BYTES) {
      if (payload.context.entries.length > 0) {
        payload.context.entries.pop();
        payload.context.omittedOlderEntries += 1;
      } else if (payload.context.spendingByCategory.length > 1) {
        payload.context.spendingByCategory.pop();
      } else if (payload.context.incomeByCategory.length > 1) {
        payload.context.incomeByCategory.pop();
      } else if (payload.history.length > 0) {
        payload.history.shift();
      } else if (payload.summary.length > 200) {
        payload.summary = payload.summary.slice(0, payload.summary.length - 100);
      } else {
        break;
      }
    }

    return payload;
  }

  // True when the question mentions this category by name.
  // Whole words only, so "on time" never matches "Part-time / Reward".
  function questionMentionsCategory(query, categoryName) {
    const lowerCategory = categoryName.toLowerCase();
    const queryWords = query.split(/[^a-z0-9]+/);
    if (queryWords.includes(lowerCategory)) return true;
    if (lowerCategory.includes(' ') && query.includes(lowerCategory)) return true;

    // Skip filler and money-generic words. Without this, a category like
    // "Pocket Money" would match any question that says "money".
    const ignoredWords = ['other', 'part', 'time', 'money', 'cash', 'income', 'expense', 'spending'];
    const categoryWords = lowerCategory.split(/[^a-z0-9]+/);
    for (const word of categoryWords) {
      if (word.length < 4 || ignoredWords.includes(word)) continue;
      if (queryWords.includes(word)) return true;
      if (word.endsWith('s') && queryWords.includes(word.slice(0, -1))) return true;
    }
    return false;
  }

  function formatCoachEntryLine(entry) {
    const sign = entry.type === 'in' ? '+' : '-';
    const notePart = entry.note ? `, ${entry.note}` : '';
    return `${entry.date}: ${sign}${formatRupees(entry.amount)} (${entry.category}${notePart})`;
  }

  // Answer from the saved numbers when the AI service is unreachable.
  function buildOfflineFinanceReply(appState, question = '', today = getTodayISO()) {
    const query = cleanText(question, MAX_QUESTION_CHARS).toLowerCase();
    if (!query || /\b(full|review|overall|overview|summary|everything)\b/.test(query)) {
      return buildFallbackAdvice(appState, today);
    }

    const context = buildCoachContext(appState, today);

    // 1. A named spending or income category.
    const matchedReplies = [];
    for (const item of context.spendingByCategory) {
      if (questionMentionsCategory(query, item.category)) {
        matchedReplies.push(`**${item.category}**: ${formatRupees(item.amount)} spent (${item.pct}% of spending).`);
      }
    }
    for (const item of context.incomeByCategory) {
      if (questionMentionsCategory(query, item.category)) {
        matchedReplies.push(`**${item.category}**: ${formatRupees(item.amount)} received (${item.pct}% of income).`);
      }
    }
    if (matchedReplies.length > 0) return matchedReplies.join('\n\n');

    // 2. Monthly budget.
    if (/\b(budget|budgets|limit|overspend|overspending)\b/.test(query)) {
      const monthName = formatMonth(context.monthlyBudget.month);
      if (!context.monthlyBudget.hasBudget) {
        return `You have not set a monthly budget limit yet. So far in ${monthName}, you have spent ${formatRupees(context.monthlyBudget.spent)}.`;
      }
      if (context.monthlyBudget.status === 'over') {
        return `Your **${monthName} budget** is over limit: spent ${formatRupees(context.monthlyBudget.spent)} out of ${formatRupees(context.monthlyBudget.limit)} (${context.monthlyBudget.pct}%, over by ${formatRupees(context.monthlyBudget.overBy)}).`;
      }
      return `Your **${monthName} budget** is at ${context.monthlyBudget.pct}%: spent ${formatRupees(context.monthlyBudget.spent)} out of ${formatRupees(context.monthlyBudget.limit)}, with **${formatRupees(context.monthlyBudget.remaining)}** left.`;
    }

    // 3. Savings goal, daily pace, milestones and streak.
    const mentionsGoalTitle = Boolean(context.goal.title && query.includes(context.goal.title.toLowerCase()));
    if (/\b(goal|goals|target|daily|pace|milestone|milestones|streak|streaks)\b/.test(query) || mentionsGoalTitle) {
      const unlockedCount = context.milestones.filter((milestone) => milestone.unlocked).length;
      const goalInfo = getGoalMetrics(appState.goal, context.totals.savedTowardGoal, today);
      const goalSummary = describeGoalForCoach(appState, context.totals, goalInfo);
      return `${goalSummary} Current no-spend streak: ${formatDays(context.streakDays)} (${unlockedCount}/${context.milestones.length} milestones unlocked).`;
    }

    // 4. Smart alerts.
    if (/\b(alert|alerts|warning|warnings)\b/.test(query)) {
      return context.smartAlerts.join('\n');
    }

    // 5. This week, recent entries and the spending list.
    if (/\b(week|recent|history|entries|entry|spent|spending|spend|expense|expenses|breakdown)\b/.test(query)) {
      const recentPreview = context.entries.slice(0, 3).map(formatCoachEntryLine).join('\n');
      const weekLine = `**This week (${context.thisWeek.startDate} to ${context.thisWeek.endDate})**: spent ${formatRupees(context.thisWeek.spent)}, received ${formatRupees(context.thisWeek.received)} across ${formatCount(context.thisWeek.entryCount, 'entry', 'entries')}.`;
      const totalLine = `**All spending**: ${formatRupees(context.totals.spent)} across ${formatCount(context.spendingByCategory.length, 'category', 'categories')}.`;
      if (recentPreview) return `${weekLine}\n\n${totalLine}\n\nLatest entries:\n${recentPreview}`;
      return `${weekLine}\n\n${totalLine}`;
    }

    // 6. Balance and total money received.
    if (/\b(balance|received|income|earned|total|left)\b/.test(query)) {
      return `Your current MoneyWise balance is **${formatRupeesFull(context.totals.balance)}** (${formatRupees(context.totals.received)} received, ${formatRupees(context.totals.spent)} spent across ${formatCount(context.totals.pastEntryCount, 'logged entry', 'logged entries')}).`;
    }

    // 7. General money advice.
    if (/\b(save|saving|money|rupee|rs|finance|financial|afford|cost|price|buy|plan|tip|tips|advice)\b/.test(query) || query.includes('₹')) {
      return buildFallbackAdvice(appState, today);
    }

    return 'Offline mode can only answer personal finance questions using your MoneyWise numbers. Try asking about your balance, spending categories, this week, monthly budget, or savings goal.';
  }

  // The tips used when there is no useful question to answer.
  function buildFallbackAdvice(appState, today = getTodayISO()) {
    const { goalInfo, breakdown, budget, streak } = getMoneySnapshot(appState, today);
    const lines = [];

    if (goalInfo.status === 'reached') {
      lines.push(`Great work! You have already saved enough for ${appState.goal.title || 'your goal'}.`);
    } else if (goalInfo.status === 'no-date') {
      lines.push(
        `Set a target date in Goal & Budget to calculate your daily savings pace for ${formatRupees(goalInfo.remaining)} remaining.`
      );
    } else if (goalInfo.status === 'future') {
      lines.push(
        `Set aside ${formatRupees(goalInfo.dailyNeeded)} per day for the next ${formatDays(goalInfo.daysLeft)} to hit your ${formatRupees(goalInfo.targetAmount)} target.`
      );
    } else if (goalInfo.hasGoal) {
      lines.push(
        `Update your target date or add ${formatRupees(goalInfo.remaining)} to complete your goal.`
      );
    }

    if (breakdown.items.length > 0) {
      const top = breakdown.items[0];
      const trimSavings = roundMoney(top.amount * 0.15);
      let message = `Your biggest expense is ${top.category} at ${top.percentage}% (${formatRupees(top.amount)}).`;
      if (trimSavings > 0) message += ` Trimming 15% here saves ${formatRupees(trimSavings)}.`;
      lines.push(message);
    } else {
      lines.push('Log every small snack or travel expense for a week to spot your fastest savings wins.');
    }

    if (budget.state === 'over') {
      lines.push(
        `You exceeded your ${formatRupees(budget.limit)} monthly budget by ${formatRupees(budget.overBy)}. Pause non-essential spending.`
      );
    } else if (budget.state === 'warn') {
      lines.push(
        `You have used ${budget.pct}% of your monthly budget with ${formatRupees(budget.remaining)} left for the month.`
      );
    }

    if (streak >= 2) {
      lines.push(`You are on a ${streak}-day no-spend streak. Try extending it one more day.`);
    }

    return lines.join('\n\n');
  }

  // =========================================================================
  // 10. Loading, saving and backups
  // =========================================================================
  function getSystemTheme() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }

  function normalizeTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return 'system';
  }

  function resolveTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return getSystemTheme();
  }

  function createEmptyState(theme = 'system', notificationsEnabled = true) {
    return {
      theme: normalizeTheme(theme),
      notificationsEnabled: typeof notificationsEnabled === 'boolean' ? notificationsEnabled : true,
      goal: { title: '', targetAmount: 0, targetDate: '' },
      monthlyBudget: 0,
      entries: [],
    };
  }

  function createSampleState(today = getTodayISO()) {
    return {
      theme: 'system',
      notificationsEnabled: true,
      goal: { title: 'Headphones', targetAmount: 2000, targetDate: addDays(today, 20) },
      monthlyBudget: 1500,
      entries: [
        { id: 'sample_1', type: 'in', amount: 1500, category: 'Pocket Money', date: addDays(today, -5), note: 'Monthly pocket money', createdAt: '2026-01-01T09:00:00.000Z' },
        { id: 'sample_2', type: 'out', amount: 270, category: 'Food & Snacks', date: addDays(today, -4), note: 'Canteen snacks & juice', createdAt: '2026-01-02T13:00:00.000Z' },
        { id: 'sample_3', type: 'out', amount: 180, category: 'Travel', date: addDays(today, -3), note: 'Bus pass top-up', createdAt: '2026-01-03T10:00:00.000Z' },
        { id: 'sample_4', type: 'out', amount: 150, category: 'Books', date: addDays(today, -2), note: 'Science notebook & pens', createdAt: '2026-01-04T16:00:00.000Z' },
        { id: 'sample_5', type: 'in', amount: 300, category: 'Allowance / Gift', date: addDays(today, -1), note: 'Weekend help reward', createdAt: '2026-01-05T18:00:00.000Z' },
      ],
    };
  }

  // Keep only the parts of saved data that are valid. A broken row is dropped
  // instead of making the whole app fail.
  function sanitizeLoadedState(raw) {
    if (!raw || typeof raw !== 'object') return createEmptyState();

    const theme = normalizeTheme(raw.theme);
    const notificationsEnabled =
      typeof raw.notificationsEnabled === 'boolean' ? raw.notificationsEnabled : true;

    const seenIds = new Set();
    const entries = [];

    if (Array.isArray(raw.entries)) {
      for (const item of raw.entries) {
        if (!item || typeof item !== 'object') continue;
        const check = validateEntryInput(item);
        if (!check.ok) continue;

        let id = cleanText(item.id, 64);
        if (!id || seenIds.has(id)) id = newEntryId();
        seenIds.add(id);

        entries.push({
          id,
          ...check.value,
          createdAt: cleanText(item.createdAt, 40) || new Date().toISOString(),
        });
      }
    }

    let rawGoal = {};
    if (raw.goal && typeof raw.goal === 'object') rawGoal = raw.goal;
    const targetAmount = parsePositiveRupees(rawGoal.targetAmount);
    let goalTitle = cleanText(rawGoal.title, 60);
    if (!goalTitle && targetAmount > 0) goalTitle = 'Savings Goal';

    return {
      theme,
      notificationsEnabled,
      goal: {
        title: goalTitle,
        targetAmount,
        targetDate: isValidCalendarDate(rawGoal.targetDate) ? rawGoal.targetDate : '',
      },
      monthlyBudget: parsePositiveRupees(raw.monthlyBudget),
      entries,
    };
  }

  function buildBackupJSON(currentState) {
    return JSON.stringify(
      {
        app: 'MoneyWise',
        version: 1,
        exportDate: new Date().toISOString(),
        entries: currentState.entries,
        goal: currentState.goal,
        monthlyBudget: currentState.monthlyBudget,
        settings: {
          theme: currentState.theme,
          notificationsEnabled: currentState.notificationsEnabled,
        },
      },
      null,
      2
    );
  }

  // True when the saved state contains something a user would miss.
  function hasFinancialData(appState) {
    const goalTitle = String(appState.goal.title || '').trim();
    return (
      appState.entries.length > 0 ||
      goalTitle !== '' ||
      appState.goal.targetAmount > 0 ||
      appState.monthlyBudget > 0
    );
  }

  // Reads a backup and reports how many entry rows were dropped as invalid.
  // The import dialog decides what to do with that count.
  function readBackupJSON(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) return null;
    const byteLength = new TextEncoder().encode(jsonText).byteLength;
    if (byteLength > MAX_IMPORT_BYTES) return null;

    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

      // Only files made by this app count as backups. A partial JSON file with
      // an "entries" or "goal" key must not be able to wipe the saved state.
      if (parsed.app !== 'MoneyWise') return null;
      if (!Array.isArray(parsed.entries)) return null;

      let settings = parsed;
      if (parsed.settings && typeof parsed.settings === 'object') {
        settings = parsed.settings;
      }
      const cleanState = sanitizeLoadedState({
        entries: parsed.entries,
        goal: parsed.goal,
        monthlyBudget: parsed.monthlyBudget,
        theme: settings.theme,
        notificationsEnabled: settings.notificationsEnabled,
      });

      return {
        state: cleanState,
        totalEntries: parsed.entries.length,
        keptEntries: cleanState.entries.length,
        droppedEntries: parsed.entries.length - cleanState.entries.length,
      };
    } catch {
      return null;
    }
  }

  function parsePathView(pathname = '') {
    const cleanPath = String(pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
    const firstPart = cleanPath.split('/')[0];
    const isKnownViewPath = !cleanPath || cleanPath === 'index.html' || VIEWS.includes(firstPart);
    return { isKnownViewPath, view: VIEWS.includes(firstPart) ? firstPart : 'home' };
  }

  function resolveRouteFromLocation(pathname = '', hash = '', historyState = null) {
    const cleanHash = String(hash || '')
      .replace(/^#\/?/, '')
      .split(/[?#]/)[0]
      .trim()
      .toLowerCase();
    if (cleanHash && VIEWS.includes(cleanHash)) return cleanHash;

    if (historyState && typeof historyState.view === 'string' && VIEWS.includes(historyState.view)) {
      return historyState.view;
    }

    return parsePathView(pathname).view;
  }

  // Allow overlay scrolling only when the panel overflows and has room in that direction.
  function canScrollInsidePanel(panel, deltaY) {
    if (!panel || panel.scrollHeight <= panel.clientHeight + 1) return false;
    if (deltaY < 0) return panel.scrollTop > 0;
    if (deltaY > 0) return panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1;
    return false;
  }

  // One entry row. Home rows are buttons; history rows carry edit and delete buttons.
  function renderEntryRowHTML(entry, withCardActions) {
    const isIn = entry.type === 'in';
    const safeId = escapeHtml(entry.id);
    const catTint = categoryStyle(entry.category).tint;
    const title = entry.note || entry.category;
    const rowClass = withCardActions ? 'glass-card history-entry-card' : 'entry-row';
    const rowAttrs = withCardActions ? '' : ' tabindex="0" role="button"';

    let actionsHTML = '';
    if (withCardActions) {
      actionsHTML = `
        <div class="entry-actions">
          <button type="button" class="row-action-btn" data-edit-id="${safeId}" aria-label="Edit entry">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>
          </button>
          <button type="button" class="row-action-btn delete" data-delete-id="${safeId}" aria-label="Delete entry">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      `;
    }

    const arrowIcon = isIn
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 7 10 10M17 7v10H7"/></svg>';

    return `
      <div class="${rowClass}" data-entry-id="${safeId}"${rowAttrs}>
        <span class="entry-icon ${isIn ? 'tint-green' : 'tint-rose'}" aria-hidden="true">${arrowIcon}</span>
        <div class="entry-body">
          <p class="entry-title">${escapeHtml(title)}</p>
          <p class="entry-meta">
            <span class="cat-chip ${catTint}">${escapeHtml(entry.category)}</span>
            <span>${escapeHtml(formatRelativeDate(entry.date))}</span>
          </p>
        </div>
        <div class="entry-right">
          <span class="entry-amount tabular-nums ${isIn ? 'metric-in' : 'metric-out'}">
            ${isIn ? '+' : '-'}${escapeHtml(formatRupees(entry.amount))}
          </span>
          ${actionsHTML}
        </div>
      </div>
    `;
  }

  // These helpers are exported only so the Node tests can call them.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      isValidCalendarDate,
      validateEntryInput,
      computeTotals,
      computeCategoryBreakdown,
      computeNoSpendStreak,
      computeMonthlySpending,
      getBudgetStatus,
      computeSmartAlerts,
      filterEntries,
      buildCoachSummary,
      buildCoachContext,
      buildCoachPayload,
      buildFallbackAdvice,
      buildOfflineFinanceReply,
      getSystemTheme,
      resolveTheme,
      createEmptyState,
      createSampleState,
      sanitizeLoadedState,
      sanitizeCoachChats,
      formatCoachChatTimestamp,
      buildBackupJSON,
      readBackupJSON,
      hasFinancialData,
      getRecentEntries,
      getTourTargetTop,
      canScrollInsidePanel,
      renderEntryRowHTML,
      formatRupees,
      formatRupeesFull,
      resolveRouteFromLocation,
      TOUR_STEPS,
    };
  }

  // The browser code below needs a real screen, so stop here in Node.
  if (typeof document === 'undefined') return;

  if (typeof window !== 'undefined' && window.history && 'scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }

  // =========================================================================
  // 11. Page state
  // =========================================================================
  let state = loadState();
  let currentView = 'home';
  let editingEntryId = null;
  let modalEntryType = 'out';
  let modalSelectedCategory = EXPENSE_CATEGORIES[0];
  let confirmCallback = null;
  let toastTimer = null;
  let lastFocusedEl = null;
  let touchStartY = 0;
  let onboardingSeen = hasSeenOnboarding();
  let tourStepIndex = 0;
  let coachRequestSeq = 0;
  let coachAbortController = null;
  let coachChatHistory = [];
  let coachChats = loadCoachChats();
  let activeCoachChatId = null;
  let coachLoading = false;
  let newChatPressTimer = null;
  let suppressNewChatClick = false;

  // The History filters are kept here so they survive a redraw.
  const filters = {
    type: 'all',
    category: 'all',
    thisWeek: false,
    fromDate: '',
    toDate: '',
    search: '',
  };

  function getEl(id) {
    return document.getElementById(id);
  }

  function isVisible(id) {
    const element = getEl(id);
    if (!element) return false;
    return !element.classList.contains('hidden');
  }

  function isTouchPointer() {
    return Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function isActiveModal(id) {
    const element = getEl(id);
    if (!element) return false;
    return !element.classList.contains('hidden') && !element.classList.contains('is-closing');
  }

  function findEntryById(id) {
    return state.entries.find((entry) => entry.id === id);
  }

  function setFieldError(errorId, message) {
    const errorElement = getEl(errorId);
    if (!errorElement) return;
    errorElement.textContent = message || '';
    errorElement.classList.toggle('hidden', !message);
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return createEmptyState();
      return sanitizeLoadedState(JSON.parse(saved));
    } catch {
      return createEmptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  // Saved chats live in their own key so the finance backup format stays the same.
  // Bad rows are skipped and oversized data is trimmed so the list always loads.
  function sanitizeCoachChats(rawChats) {
    if (!Array.isArray(rawChats)) return [];

    const chats = [];
    const seenIds = new Set();

    for (const rawChat of rawChats) {
      if (!rawChat || typeof rawChat !== 'object' || !Array.isArray(rawChat.messages)) continue;

      const messages = [];
      for (const rawMessage of rawChat.messages) {
        if (!rawMessage || typeof rawMessage !== 'object') continue;
        if (rawMessage.role !== 'user' && rawMessage.role !== 'assistant') continue;

        const text = cleanText(rawMessage.text, MAX_COACH_MESSAGE_CHARS);
        if (!text) continue;

        const message = { role: rawMessage.role, text };
        const badge = cleanText(rawMessage.badge, 30);
        if (badge) message.badge = badge;
        messages.push(message);
      }

      if (messages.length === 0) continue;

      let id = cleanText(rawChat.id, 64);
      if (!id || seenIds.has(id)) id = newEntryId();
      seenIds.add(id);

      const savedTime = new Date(rawChat.updatedAt).getTime();
      const updatedAt = Number.isFinite(savedTime)
        ? new Date(savedTime).toISOString()
        : new Date().toISOString();

      chats.push({
        id,
        messages: messages.slice(-MAX_CHAT_MESSAGES),
        updatedAt,
      });
    }

    chats.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return chats.slice(0, MAX_SAVED_COACH_CHATS);
  }

  function loadCoachChats() {
    try {
      return sanitizeCoachChats(JSON.parse(localStorage.getItem(COACH_CHATS_KEY)));
    } catch {
      return [];
    }
  }

  function saveCoachChatList(chats) {
    try {
      localStorage.setItem(COACH_CHATS_KEY, JSON.stringify(chats));
      return true;
    } catch {
      return false;
    }
  }

  function formatCoachChatTimestamp(isoTimestamp) {
    const savedTime = new Date(isoTimestamp).getTime();
    if (!Number.isFinite(savedTime)) return '';
    return new Date(savedTime).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function showToast(message) {
    const toast = getEl('toastBanner');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 2400);
  }

  function showSaveToast(savedOk, successMessage) {
    if (savedOk) {
      showToast(successMessage);
    } else {
      showToast('Saved in memory only: browser storage is full or blocked.');
    }
  }

  // Every change follows the same four steps: save, stop any coach answer that
  // is still arriving, redraw the screens, then tell the user what happened.
  // The open chat itself is kept; only the answer in flight is stopped.
  function saveChanges(toastText) {
    const saved = saveState();
    cancelCoachRequest();
    renderAll();
    showSaveToast(saved, toastText);
    return saved;
  }

  // Used after an import, a sample load or a full reset.
  function applyStateAndRefresh(toastMessage) {
    applyTheme(state.theme);
    syncGoalInputs();
    clearFilterValues();
    setFieldError('importError', '');
    saveChanges(toastMessage);
  }

  // =========================================================================
  // 12. Shared screen helpers (toast, theme, dialogs, navigation)
  // =========================================================================
  // Prevent wheel or touch scrolling on the page behind an open modal or popover.
  function blockBackgroundScroll(event, deltaY) {
    let panel = null;
    if (event.target instanceof Element) {
      panel = event.target.closest('.modal-sheet, .alerts-popover-list, .welcome-card, .tour-card, .coach-fs-body, .coach-history-list, .coach-input');
    }
    if (canScrollInsidePanel(panel, deltaY)) return;
    event.preventDefault();
  }

  function syncBodyModalLock() {
    const welcomeOpen = isVisible('welcomeOverlay');
    const tourOpen = isVisible('tourOverlay');
    const coachOpen = isVisible('coachChatOverlay');
    const entryOpen = isActiveModal('entryModalBackdrop');
    const confirmOpen = isActiveModal('confirmModalBackdrop');
    const alertsOpen = isVisible('alertsPanel');
    const fullOverlayOpen = welcomeOpen || tourOpen || coachOpen || entryOpen || confirmOpen;
    const lockScroll = fullOverlayOpen || alertsOpen;

    // Lock html too because html owns page scrolling when overflow-x is clip.
    document.documentElement.classList.toggle('modal-open', lockScroll);
    document.body.classList.toggle('modal-open', lockScroll);

    // Keep background controls out of keyboard and screen-reader reach.
    // The alerts popover sits inside the shell, so only the areas behind it
    // go inert; the popover itself must stay usable.
    getEl('appShell').inert = fullOverlayOpen;
    getEl('appHeader').inert = alertsOpen;
    ['.app-main', '.app-bottom-nav'].forEach((selector) => {
      const element = document.querySelector(selector);
      if (element) element.inert = alertsOpen;
    });
  }

  function getActiveOverlayContainer() {
    if (isVisible('welcomeOverlay')) return getEl('welcomeOverlay');
    if (isVisible('tourOverlay')) return getEl('tourCard');
    if (isActiveModal('confirmModalBackdrop')) return getEl('confirmModalBackdrop');
    if (isVisible('coachHistoryLayer')) return getEl('coachHistoryLayer');
    if (isVisible('coachChatOverlay')) return getEl('coachChatOverlay');
    if (isActiveModal('entryModalBackdrop')) return getEl('entryModalBackdrop');
    if (isVisible('alertsPanel')) return getEl('alertsPanel');
    return null;
  }

  // Keep Tab and Shift+Tab inside the open dialog or popover.
  function trapFocusInContainer(event, container) {
    const focusables = Array.from(
      container.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => element.getClientRects().length > 0 && !element.closest('.hidden'));
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const outside = !container.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }

  function applyTheme(theme) {
    const isDark = resolveTheme(theme) === 'dark';
    document.documentElement.classList.toggle('dark', isDark);

    const meta = getEl('theme-color-meta');
    if (meta) meta.content = isDark ? '#0A0A0A' : '#F8F9FA';

    document.querySelectorAll('[data-theme-mode]').forEach((button) => {
      const selected = button.dataset.themeMode === theme;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function setThemeMode(mode) {
    state.theme = normalizeTheme(mode);
    const saved = saveState();
    applyTheme(state.theme);
    if (!saved) showSaveToast(false);
  }

  // Remember which page button opened a dialog so closing returns keyboard focus.
  function rememberTriggerFocus() {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    // Keep the original page button when one overlay opens another (for example Edit -> Delete).
    if (active.closest('.modal-backdrop, .coach-fs-overlay, .alerts-popover, .tour-card, .welcome-card')) return;
    if (!active.closest('.hidden')) {
      lastFocusedEl = active;
    }
  }

  function restoreTriggerFocus() {
    if (lastFocusedEl && lastFocusedEl.isConnected && !lastFocusedEl.closest('.hidden')) {
      lastFocusedEl.focus();
    }
    lastFocusedEl = null;
  }

  function showModalBackdrop(backdropId) {
    const backdrop = getEl(backdropId);
    if (!backdrop) return;
    clearTimeout(backdrop.closeTimer);
    backdrop.classList.remove('is-closing');
    backdrop.classList.remove('hidden');
    syncBodyModalLock();
  }

  function closeModalBackdrop(backdropId, restoreFocus = true, immediate = false) {
    const backdrop = getEl(backdropId);
    if (!backdrop) return;

    if (immediate) {
      clearTimeout(backdrop.closeTimer);
      backdrop.classList.remove('is-closing');
      backdrop.classList.add('hidden');
      syncBodyModalLock();
      if (restoreFocus) restoreTriggerFocus();
      return;
    }

    // Already closed, or already sliding away.
    if (backdrop.classList.contains('hidden') || backdrop.classList.contains('is-closing')) return;

    if (prefersReducedMotion()) {
      backdrop.classList.add('hidden');
      syncBodyModalLock();
      if (restoreFocus) restoreTriggerFocus();
      return;
    }

    // Release the page underneath before moving focus back to it.
    backdrop.classList.add('is-closing');
    syncBodyModalLock();
    if (restoreFocus) restoreTriggerFocus();

    backdrop.closeTimer = setTimeout(() => {
      backdrop.classList.remove('is-closing');
      backdrop.classList.add('hidden');
      syncBodyModalLock();
    }, 260);
  }

  function openAlertsPopover() {
    rememberTriggerFocus();
    getEl('alertsPanel').classList.remove('hidden');
    getEl('alertsBackdrop').classList.remove('hidden');
    getEl('alertsToggleBtn').setAttribute('aria-expanded', 'true');
    syncBodyModalLock();
    getEl('closeAlertsBtn').focus();
  }

  function closeAlertsPopover(restoreFocus = false) {
    const wasOpen = isVisible('alertsPanel');
    getEl('alertsBackdrop').classList.add('hidden');
    getEl('alertsToggleBtn').setAttribute('aria-expanded', 'false');
    getEl('alertsPanel').classList.add('hidden');
    syncBodyModalLock();
    if (!wasOpen) return;
    if (restoreFocus) restoreTriggerFocus();
    else lastFocusedEl = null;
  }

  function openConfirmDialog({ title, message, confirmLabel, onConfirm }) {
    rememberTriggerFocus();
    getEl('confirmTitle').textContent = title;
    getEl('confirmMessage').textContent = message;
    getEl('confirmOkBtn').textContent = confirmLabel || 'Confirm';
    confirmCallback = onConfirm;
    showModalBackdrop('confirmModalBackdrop');
    getEl('confirmCancelBtn').focus();
  }

  function closeConfirmDialog(restoreFocus = true, immediate = false) {
    confirmCallback = null;
    closeModalBackdrop('confirmModalBackdrop', restoreFocus, immediate);
  }

  function confirmDeleteEntry(entryId) {
    openConfirmDialog({
      title: 'Delete Entry',
      message: 'Remove this record permanently? Totals, charts, and alerts will update immediately.',
      confirmLabel: 'Delete',
      onConfirm: () => deleteEntry(entryId),
    });
  }

  // Keep the address bar on "/" so refreshing never 404s on static hosting.
  function syncBrowserUrl(view, replace = false) {
    if (typeof window === 'undefined' || !window.history || window.location.protocol === 'file:') return;

    const { isKnownViewPath } = parsePathView(window.location.pathname);
    const targetPath = isKnownViewPath ? '/' : window.location.pathname;
    const nextUrl = `${targetPath}${window.location.search || ''}`;

    const isCleanNow = window.location.pathname === targetPath && !window.location.href.includes('#');
    const sameState = window.history.state && window.history.state.view === view;
    if (isCleanNow && sameState) return;

    try {
      if (replace) window.history.replaceState({ view }, '', nextUrl);
      else window.history.pushState({ view }, '', nextUrl);
    } catch {
      // Some embedded browsers block the History API.
    }
  }

  function setActiveView(view, options = {}) {
    const historyMode = options.historyMode || 'push';
    const nextView = VIEWS.includes(view) ? view : 'home';
    const shouldReplace = historyMode === 'replace' || (historyMode === 'push' && nextView === currentView);

    currentView = nextView;
    if (historyMode !== 'none') syncBrowserUrl(currentView, shouldReplace);

    document.querySelectorAll('.page-view').forEach((section) => {
      section.classList.toggle('hidden', section.dataset.view !== currentView);
    });

    document.querySelectorAll('.nav-tab').forEach((button) => {
      const isCurrent = button.dataset.nav === currentView;
      button.classList.toggle('active', isCurrent);
      if (isCurrent) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    getEl('settingsHeaderBtn').classList.toggle('active', currentView === 'settings');
    setFieldError('goalError', '');
    setFieldError('budgetError', '');
    setFieldError('importError', '');
    if (currentView === 'goal') syncGoalInputs();
    if (currentView !== 'home') resetHeroAnimations();

    closeAlertsPopover(false);
    closeCategoryMenu(false);
    closeEntryModal(false, true);
    closeConfirmDialog(false, true);
    closeCoachChat(false);
    lastFocusedEl = null;

    window.scrollTo({ top: 0, behavior: 'instant' });
    renderAll();
  }

  function renderAlerts(alerts) {
    const count = alerts.length;
    const showBadge = state.notificationsEnabled && count > 0;
    const badge = getEl('alertsBadge');
    badge.textContent = String(count);
    badge.classList.toggle('hidden', !showBadge);

    let bellLabel = 'Open smart alerts';
    if (showBadge) {
      const unit = count === 1 ? 'alert' : 'alerts';
      bellLabel = `Open smart alerts, ${count} ${unit}`;
    }
    getEl('alertsToggleBtn').setAttribute('aria-label', bellLabel);

    const html = alerts
      .map(
        (alert) => `
          <div class="alert-item tone-${escapeHtml(alert.tone)}">
            <span class="alert-dot" aria-hidden="true"></span>
            <p class="alert-text">${escapeHtml(alert.text)}</p>
          </div>
        `
      )
      .join('');

    getEl('homeAlertsList').innerHTML = html;
    if (state.notificationsEnabled) {
      getEl('alertsPopoverList').innerHTML = html;
    } else {
      getEl('alertsPopoverList').innerHTML = `<p class="meta-text popover-note">Alert badge paused in Settings.</p>${html}`;
    }
  }

  function renderAll() {
    const todayISO = getTodayISO();
    renderAlerts(computeSmartAlerts(state.entries, state.goal, state.monthlyBudget, todayISO));

    if (currentView === 'home') renderHome(todayISO);
    else if (currentView === 'history') renderHistory(todayISO);
    else if (currentView === 'goal') renderGoalView(todayISO);
    else if (currentView === 'coach') renderCoachView(buildCoachSummary(state, todayISO));
    else if (currentView === 'settings') renderSettingsView();
  }

  // =========================================================================
  // 13. Welcome screen and guided tour
  // =========================================================================
  function hasSeenOnboarding() {
    try {
      return localStorage.getItem(ONBOARDING_KEY) === '1';
    } catch {
      return false;
    }
  }

  function markOnboardingSeen() {
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // Storage is unavailable; the app still works and onboarding shows again.
    }
  }

  function focusAfterOnboarding() {
    const activeTab = document.querySelector('.nav-tab.active');
    if (activeTab instanceof HTMLElement) activeTab.focus();
  }

  function openWelcome() {
    getEl('welcomeOverlay').classList.remove('hidden');
    syncBodyModalLock();
    getEl('welcomeStartTourBtn').focus();
  }

  function dismissWelcome(withTour) {
    onboardingSeen = true;
    markOnboardingSeen();
    getEl('welcomeOverlay').classList.add('hidden');
    syncBodyModalLock();
    if (withTour) startTour();
    else focusAfterOnboarding();
  }

  // Scroll the target into the safe band between header and bottom nav.
  function scrollTourTargetIntoView(step) {
    const target = document.querySelector(step.target);
    if (!target) return;
    if (target.closest('.app-header, .app-bottom-nav')) return;

    const card = getEl('tourCard');
    const cardHeight = card ? card.offsetHeight : 0;
    if (!cardHeight) return;

    const safeTop = getEl('appHeader').getBoundingClientRect().height + 8;
    const navTop = document.querySelector('.app-bottom-nav').getBoundingClientRect().top;
    const safeBottom = navTop - 8;
    const rect = target.getBoundingClientRect();
    const targetTop = getTourTargetTop({
      targetTop: rect.top,
      targetHeight: rect.height,
      cardHeight,
      safeTop,
      safeBottom,
      scrollY: window.scrollY,
    });

    if (targetTop === null) return;
    window.scrollBy({ top: rect.top - targetTop, left: 0, behavior: 'instant' });
  }

  // Draw the glowing tour frame around the target, clipped to the visible safe area.
  function placeTourSpotlight(targetRect, isFixedTarget, safeTop, safeBottom) {
    const spotlight = getEl('tourSpotlight');
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const pad = 6;
    const edge = 6; // Leaves room for the 2px border and 4px outer glow.

    let spotMinTop = Math.max(edge, safeTop);
    let spotMaxBottom = Math.min(viewportHeight - edge, safeBottom);
    if (isFixedTarget) {
      spotMinTop = edge;
      spotMaxBottom = viewportHeight - edge;
    }

    const spotTop = Math.min(spotMaxBottom, Math.max(spotMinTop, targetRect.top - pad));
    const spotLeft = Math.min(viewportWidth - edge, Math.max(edge, targetRect.left - pad));
    const spotBottom = Math.min(spotMaxBottom, Math.max(spotTop, targetRect.bottom + pad));
    const spotRight = Math.min(viewportWidth - edge, targetRect.right + pad);

    spotlight.style.top = `${Math.round(spotTop)}px`;
    spotlight.style.left = `${Math.round(spotLeft)}px`;
    spotlight.style.width = `${Math.round(Math.max(0, spotRight - spotLeft))}px`;
    spotlight.style.height = `${Math.round(Math.max(0, spotBottom - spotTop))}px`;
  }

  // Place the tour explanation card below or above the target without leaving the screen.
  function placeTourCard(step, targetRect, safeTop, safeBottom) {
    const card = getEl('tourCard');
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const cardWidth = Math.min(360, viewportWidth - 24);
    card.style.width = `${cardWidth}px`;

    const cardHeight = card.offsetHeight;
    const gap = 10;
    let belowEdge = targetRect.bottom;
    if (step.cardBelow) {
      const belowAnchor = document.querySelector(step.cardBelow);
      if (belowAnchor) {
        belowEdge = Math.max(targetRect.bottom, belowAnchor.getBoundingClientRect().bottom);
      }
    }

    const below = Math.max(safeTop, belowEdge + gap);
    const above = targetRect.top - gap - cardHeight;

    let top;
    if (below + cardHeight <= safeBottom) {
      top = below;
    } else if (above >= safeTop) {
      top = above;
    } else {
      const roomBelow = safeBottom - below;
      const roomAbove = targetRect.top - gap - safeTop;
      top = roomBelow >= roomAbove ? safeBottom - cardHeight : safeTop;
    }

    top = Math.max(8, Math.min(viewportHeight - cardHeight - 8, top));
    const centeredLeft = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    const left = Math.max(12, Math.min(viewportWidth - cardWidth - 12, centeredLeft));

    card.style.top = `${Math.round(top)}px`;
    card.style.left = `${Math.round(left)}px`;
  }

  function positionTour(step) {
    const target = document.querySelector(step.target);
    if (!target) return;

    const targetRect = target.getBoundingClientRect();
    const safeTop = getEl('appHeader').getBoundingClientRect().height + 8;
    const safeBottom = document.querySelector('.app-bottom-nav').getBoundingClientRect().top - 8;
    const isFixedTarget = Boolean(target.closest('.app-header, .app-bottom-nav'));

    placeTourSpotlight(targetRect, isFixedTarget, safeTop, safeBottom);
    placeTourCard(step, targetRect, safeTop, safeBottom);
  }

  function renderTourStep() {
    const step = TOUR_STEPS[tourStepIndex];
    if (step.view !== currentView) setActiveView(step.view, { historyMode: 'replace' });

    getEl('tourStepPill').textContent = `Step ${tourStepIndex + 1} of ${TOUR_STEPS.length}`;
    getEl('tourTitle').textContent = step.title;
    getEl('tourText').textContent = step.text;
    getEl('tourDots').innerHTML = TOUR_STEPS.map(
      (_, index) => `<span class="tour-dot${index === tourStepIndex ? ' active' : ''}"></span>`
    ).join('');
    getEl('tourBackBtn').disabled = tourStepIndex === 0;
    getEl('tourNextBtn').textContent = tourStepIndex === TOUR_STEPS.length - 1 ? 'Done' : 'Next';

    scrollTourTargetIntoView(step);
    positionTour(step);
    getEl('tourTitle').focus({ preventScroll: true });
  }

  function startTour() {
    tourStepIndex = 0;
    document.body.classList.add('tour-active');
    getEl('tourOverlay').classList.remove('hidden');
    syncBodyModalLock();
    renderTourStep();
  }

  function endTour() {
    if (!isVisible('tourOverlay')) return;
    onboardingSeen = true;
    markOnboardingSeen();
    getEl('tourOverlay').classList.add('hidden');
    document.body.classList.remove('tour-active');
    tourStepIndex = 0;
    syncBodyModalLock();
    focusAfterOnboarding();
  }

  function stepTour(delta) {
    if (delta > 0 && tourStepIndex >= TOUR_STEPS.length - 1) {
      endTour();
      return;
    }
    const nextIndex = tourStepIndex + delta;
    if (nextIndex < 0 || nextIndex >= TOUR_STEPS.length) return;
    tourStepIndex = nextIndex;
    renderTourStep();
  }

  function closeOnboardingBeforeRoute() {
    if (isVisible('tourOverlay')) endTour();
    else if (isVisible('welcomeOverlay')) dismissWelcome(false);
  }

  // =========================================================================
  // 14. Home screen
  // =========================================================================
  function renderSparklineSVG(entries, today = getTodayISO()) {
    // Oldest first, so the line reads left to right like time.
    const oldestFirst = entries
      .filter((entry) => isPastOrTodayEntry(entry, today))
      .sort(sortOldestFirst);

    let runningBalance = 0;
    const points = oldestFirst.map((entry) => {
      const change = entry.type === 'in' ? entry.amount : -entry.amount;
      runningBalance = roundMoney(runningBalance + change);
      return runningBalance;
    });

    // A flat line still needs two points to draw.
    if (points.length === 0) points.push(0, 0);
    else if (points.length === 1) points.unshift(0);

    const minValue = Math.min(...points);
    const maxValue = Math.max(...points);
    const span = maxValue - minValue || 1;

    const coords = points.map((value, index) => {
      const posX = (index / (points.length - 1)) * 76 + 2;
      const posY = 26 - ((value - minValue) / span) * 20;
      return `${posX.toFixed(1)},${posY.toFixed(1)}`;
    });

    const linePath = `M${coords.join(' L')}`;
    const areaPath = `${linePath} L78,29 L2,29 Z`;

    return `
      <svg viewBox="0 0 80 30" width="64" height="32" fill="none">
        <defs>
          <linearGradient id="mwSparkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.32" />
            <stop offset="100%" stop-color="var(--primary)" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#mwSparkGrad)" />
        <path d="${linePath}" stroke="var(--primary)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    `;
  }

  function renderDonutSVG(breakdown) {
    const radius = 46;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const segments = breakdown.items.map((item) => {
      const arcLength = breakdown.totalSpent > 0 ? (item.amount / breakdown.totalSpent) * circumference : 0;
      const dashArray = `${arcLength.toFixed(2)} ${circumference.toFixed(2)}`;
      const dashOffset = (-offset).toFixed(2);
      offset += arcLength;
      return `<circle cx="64" cy="64" r="${radius}" fill="none" stroke="${escapeHtml(item.color)}" stroke-width="18" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" />`;
    });

    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 128 128" width="132" height="132" class="svg-rot-90" aria-hidden="true">
          <circle cx="64" cy="64" r="${radius}" fill="none" stroke="var(--border)" stroke-width="18" opacity="0.45" />
          ${segments.join('')}
        </svg>
        <div class="donut-center">
          <span class="donut-center-label">Spent</span>
          <span class="donut-center-val tabular-nums">${escapeHtml(formatRupees(breakdown.totalSpent))}</span>
        </div>
      </div>
    `;
  }

  // One empty-state box used by the chart, the goal card, recent list and history.
  function showEmptyState(
    container,
    { title, desc, btnLabel, btnId, wrapCard = false, headingLevel = 3 },
    onAction
  ) {
    let buttonHTML = '';
    if (btnLabel) {
      buttonHTML = `<button type="button" class="btn btn-primary btn-sm" id="${escapeHtml(btnId)}">${escapeHtml(btnLabel)}</button>`;
    }

    const innerHTML = `
      <div class="empty-state">
        <svg class="empty-illustration" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="10" y="14" width="44" height="36" rx="8" />
          <path d="M10 26h44" />
          <circle cx="42" cy="37" r="4" />
          <path d="M18 37h12" />
        </svg>
        <h${headingLevel} class="empty-title">${escapeHtml(title)}</h${headingLevel}>
        <p class="empty-desc">${escapeHtml(desc)}</p>
        ${buttonHTML}
      </div>
    `;

    container.innerHTML = wrapCard ? `<div class="glass-card">${innerHTML}</div>` : innerHTML;
    if (btnId && typeof onAction === 'function') {
      const button = getEl(btnId);
      if (button) button.addEventListener('click', onAction);
    }
  }

  function attachRowActionListeners(container) {
    container.querySelectorAll('[data-edit-id]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const entry = findEntryById(button.dataset.editId);
        if (entry) openEntryModal(entry);
      });
    });

    container.querySelectorAll('[data-delete-id]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        confirmDeleteEntry(button.dataset.deleteId);
      });
    });

    container.querySelectorAll('.entry-row').forEach((row) => {
      const openRow = () => {
        const entry = findEntryById(row.dataset.entryId);
        if (entry) openEntryModal(entry);
      };
      row.addEventListener('click', openRow);
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openRow();
        }
      });
    });
  }

  // Count a Hero number up or down instead of jumping to the new total.
  function animateNumber(element, targetValue, formatText) {
    if (!element || !Number.isFinite(targetValue)) return;
    if (element._animFrame) cancelAnimationFrame(element._animFrame);

    const startValue = Number(element.dataset.animValue || 0);

    if (prefersReducedMotion() || startValue === targetValue || typeof requestAnimationFrame !== 'function') {
      element._animFrame = 0;
      element.dataset.animValue = String(targetValue);
      element.textContent = formatText(targetValue);
      return;
    }

    const startTime = performance.now();
    const durationMs = 900;

    function step(now) {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = progress * progress * (3 - 2 * progress);
      const current = startValue + (targetValue - startValue) * eased;

      if (progress >= 1) {
        element._animFrame = 0;
        element.dataset.animValue = String(targetValue);
        element.textContent = formatText(targetValue);
        return;
      }

      element.dataset.animValue = String(current);
      element.textContent = formatText(current);
      element._animFrame = requestAnimationFrame(step);
    }

    element.textContent = formatText(startValue);
    element._animFrame = requestAnimationFrame(step);
  }

  function resetHeroAnimations() {
    ['heroBalance', 'heroReceived', 'heroSpent', 'heroGoalPct'].forEach((id) => {
      const element = getEl(id);
      if (!element) return;
      if (element._animFrame) cancelAnimationFrame(element._animFrame);
      element._animFrame = 0;
      delete element.dataset.animValue;
    });
  }

  function renderHomeHero(totals, streak, todayISO = getTodayISO()) {
    animateNumber(getEl('heroBalance'), totals.balance, formatRupeesFull);
    animateNumber(getEl('heroReceived'), totals.received, formatRupeesFull);
    animateNumber(getEl('heroSpent'), totals.spent, formatRupeesFull);
    animateNumber(getEl('heroGoalPct'), totals.goalProgressPct, (value) => `${value.toFixed(1)}%`);
    getEl('heroSparkline').innerHTML = renderSparklineSVG(state.entries, todayISO);
    getEl('streakBadge').textContent = `${streak}d no-spend`;
  }

  function renderHomeChart(breakdown) {
    const chartContainer = getEl('homeChartContainer');
    if (breakdown.items.length === 0) {
      showEmptyState(
        chartContainer,
        {
          title: 'No Spending Yet',
          desc: 'Log an expense to visualize where your pocket money goes.',
          btnLabel: 'Add Expense',
          btnId: 'emptyChartAddBtn',
        },
        () => openEntryModal(null, 'out')
      );
      return;
    }

    const legendHTML = breakdown.items
      .map(
        (item) => `
          <div class="legend-item">
            <div class="legend-row">
              <span class="legend-dot" style="background:${escapeHtml(item.color)}"></span>
              <span class="legend-name">${escapeHtml(item.category)}</span>
              <span class="legend-val tabular-nums">${escapeHtml(formatRupees(item.amount))}</span>
              <span class="legend-pct tabular-nums">${item.percentage}%</span>
            </div>
            <div class="progress-track legend-bar">
              <div class="progress-fill" style="width:${item.percentage}%;background:${escapeHtml(item.color)}"></div>
            </div>
          </div>
        `
      )
      .join('');

    chartContainer.innerHTML = `
      <div class="chart-layout">
        ${renderDonutSVG(breakdown)}
        <div class="chart-legend">${legendHTML}</div>
      </div>
    `;
  }

  function renderHomeGoalCard(totals, goalInfo) {
    const goalContainer = getEl('homeGoalSummary');
    if (!goalInfo.hasGoal) {
      showEmptyState(
        goalContainer,
        {
          title: 'No Savings Goal Set',
          desc: 'Pick a target amount and date to track daily progress.',
          btnLabel: 'Set Goal',
          btnId: 'emptyHomeGoalBtn',
        },
        () => setActiveView('goal')
      );
      return;
    }

    const ringRadius = 35;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const clampedPercent = Math.min(100, totals.goalProgressPct);
    const ringOffset = ringCircumference - (clampedPercent / 100) * ringCircumference;

    let ringPercent = Math.min(99, Math.round(totals.goalProgressPct));
    if (totals.goalProgressPct >= 100) ringPercent = 100;

    let goalMeta = `${formatRupees(goalInfo.remaining)} to go • Set target date`;
    if (goalInfo.status === 'reached') goalMeta = 'Target reached!';
    else if (goalInfo.status === 'future') goalMeta = `${formatDays(goalInfo.daysLeft)} left • ${formatRupees(goalInfo.remaining)} to go`;
    else if (goalInfo.status === 'today') goalMeta = `Due today • ${formatRupees(goalInfo.remaining)} to go`;
    else if (goalInfo.status === 'overdue') goalMeta = `Overdue ${Math.abs(goalInfo.daysLeft)}d • ${formatRupees(goalInfo.remaining)} to go`;

    const ringColor = goalInfo.reached ? 'var(--success)' : 'var(--primary)';

    goalContainer.innerHTML = `
      <div class="goal-summary-flex">
        <div class="goal-ring-wrap">
          <svg viewBox="0 0 84 84" width="84" height="84" class="svg-rot-90" aria-hidden="true">
            <circle cx="42" cy="42" r="${ringRadius}" fill="none" stroke="var(--border)" stroke-width="8" />
            <circle cx="42" cy="42" r="${ringRadius}" fill="none" stroke="${ringColor}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${ringCircumference.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" />
          </svg>
          <div class="goal-ring-center tabular-nums">${ringPercent}%</div>
        </div>
        <div class="goal-meta">
          <p class="goal-name">${escapeHtml(state.goal.title || 'Savings Goal')}</p>
          <p class="goal-sub tabular-nums"><strong>${escapeHtml(formatRupees(totals.savedTowardGoal))}</strong> of ${escapeHtml(formatRupees(goalInfo.targetAmount))}</p>
          <div class="progress-track">
            <div class="progress-fill ${goalInfo.reached ? 'success' : ''}" style="width:${clampedPercent}%"></div>
          </div>
          <p class="meta-text tabular-nums">${escapeHtml(goalMeta)}</p>
        </div>
      </div>
    `;
  }

  function renderHomeRecent(todayISO = getTodayISO()) {
    const recent = getRecentEntries(state.entries, todayISO);
    const recentList = getEl('homeRecentList');

    if (recent.length === 0) {
      showEmptyState(
        recentList,
        {
          title: 'No Entries Yet',
          desc: 'Start recording pocket money received and daily expenses.',
          btnLabel: 'Add First Entry',
          btnId: 'emptyRecentAddBtn',
        },
        () => openEntryModal(null, 'out')
      );
      return;
    }

    recentList.innerHTML = `<div class="entry-list-divide">${recent.map((entry) => renderEntryRowHTML(entry, false)).join('')}</div>`;
    attachRowActionListeners(recentList);
  }

  function renderHome(todayISO = getTodayISO()) {
    const { totals, goalInfo, breakdown, streak } = getMoneySnapshot(state, todayISO);

    renderHomeHero(totals, streak, todayISO);
    renderHomeChart(breakdown);
    renderHomeGoalCard(totals, goalInfo);
    renderHomeRecent(todayISO);
  }

  // =========================================================================
  // 15. History screen
  // =========================================================================
  function closeCategoryMenu(restoreFocus = false) {
    const menu = getEl('filterCategoryMenu');
    const button = getEl('filterCategoryBtn');
    if (!menu || !button) return;
    const wasOpen = !menu.classList.contains('hidden');
    menu.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus) button.focus();
  }

  function openCategoryMenu() {
    const menu = getEl('filterCategoryMenu');
    const button = getEl('filterCategoryBtn');
    if (!menu || !button) return;
    menu.classList.remove('hidden');
    button.setAttribute('aria-expanded', 'true');
    const selected = menu.querySelector('.select-option.active') || menu.querySelector('.select-option');
    if (selected instanceof HTMLElement) {
      selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: 'nearest' });
    }
  }

  function handleCategoryMenuKeydown(event) {
    const menu = getEl('filterCategoryMenu');
    const button = getEl('filterCategoryBtn');
    const isOpen = !menu.classList.contains('hidden');

    if (event.key === 'Tab' && isOpen) {
      // Return focus to the trigger first so Tab moves cleanly to the next filter input.
      button.focus({ preventScroll: true });
      closeCategoryMenu(false);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeCategoryMenu(true);
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!isOpen) {
      openCategoryMenu();
      return;
    }

    const options = Array.from(menu.querySelectorAll('.select-option'));
    if (!options.length) return;
    const currentIndex = options.indexOf(document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + step + options.length) % options.length;
    options[nextIndex].focus();
  }

  function renderHistoryCategoryOptions() {
    const menu = getEl('filterCategoryMenu');
    const valueLabel = getEl('filterCategoryValue');
    const allCategories = Array.from(
      new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...state.entries.map((entry) => entry.category)])
    );

    const activeValue = allCategories.includes(filters.category) ? filters.category : 'all';
    filters.category = activeValue;
    valueLabel.textContent = activeValue === 'all' ? 'All Categories' : activeValue;

    const options = [{ value: 'all', label: 'All Categories' }];
    for (const category of allCategories) {
      options.push({ value: category, label: category });
    }

    const checkIcon =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

    menu.innerHTML = options
      .map((option) => {
        const isSelected = option.value === activeValue;
        const safeValue = escapeHtml(option.value);
        const safeLabel = escapeHtml(option.label);
        return `
          <button type="button" class="select-option ${isSelected ? 'active' : ''}" role="option" data-value="${safeValue}" aria-selected="${isSelected}">
            <span>${safeLabel}</span>
            ${isSelected ? checkIcon : ''}
          </button>
        `;
      })
      .join('');
  }

  function hasActiveHistoryFilters() {
    return (
      filters.type !== 'all' ||
      filters.category !== 'all' ||
      filters.thisWeek ||
      isValidCalendarDate(filters.fromDate) ||
      isValidCalendarDate(filters.toDate) ||
      Boolean(filters.search.trim())
    );
  }

  function renderHistoryEmptyState(historyList) {
    const filtering = hasActiveHistoryFilters();
    const emptyConfig = filtering
      ? {
          title: 'No Matching Entries',
          desc: 'Try clearing or adjusting your search and date filters.',
          btnLabel: 'Reset Filters',
          btnId: 'historyEmptyActionBtn',
          wrapCard: true,
          headingLevel: 2,
        }
      : {
          title: 'No Saved Entries',
          desc: 'Add your first pocket money receipt or expense.',
          btnLabel: 'Add Entry',
          btnId: 'historyEmptyActionBtn',
          wrapCard: true,
          headingLevel: 2,
        };

    showEmptyState(historyList, emptyConfig, () => {
      if (filtering) resetFilters();
      else openEntryModal(null, 'out');
    });
  }

  function groupEntriesByDate(entries) {
    const groups = new Map();
    for (const entry of entries) {
      if (!groups.has(entry.date)) groups.set(entry.date, []);
      groups.get(entry.date).push(entry);
    }
    return groups;
  }

  function renderHistoryGroupHTML(date, items, todayISO) {
    let net = 0;
    for (const item of items) {
      net += item.type === 'in' ? item.amount : -item.amount;
    }
    net = roundMoney(net);

    const relative = formatRelativeDate(date, todayISO);
    const display = formatDate(date);
    const heading = relative === display ? display : `${relative} • ${display}`;
    const netSign = net >= 0 ? '+' : '';

    return `
      <div>
        <div class="date-group-head">
          <span>${escapeHtml(heading)}</span>
          <span class="tabular-nums">${netSign}${escapeHtml(formatRupees(net))}</span>
        </div>
        <div class="history-card-list">
          ${items.map((item) => renderEntryRowHTML(item, true)).join('')}
        </div>
      </div>
    `;
  }

  function renderHistory(todayISO = getTodayISO()) {
    renderHistoryCategoryOptions();

    const filtered = filterEntries(state.entries, filters, todayISO);
    const countWord = filtered.length === 1 ? 'entry' : 'entries';
    getEl('filterCountLabel').textContent = `${filtered.length} ${countWord}`;

    const historyList = getEl('historyList');
    if (filtered.length === 0) {
      renderHistoryEmptyState(historyList);
      return;
    }

    const groups = groupEntriesByDate(filtered);
    const groupsHTML = [];
    for (const [date, items] of groups.entries()) {
      groupsHTML.push(renderHistoryGroupHTML(date, items, todayISO));
    }

    historyList.innerHTML = groupsHTML.join('');
    attachRowActionListeners(historyList);
  }

  function clearDateRangeInputs() {
    filters.fromDate = '';
    filters.toDate = '';
    getEl('filterFromDate').value = '';
    getEl('filterToDate').value = '';
    getEl('filterFromDate').max = '';
    getEl('filterToDate').min = '';
  }

  function setThisWeekActive(active) {
    filters.thisWeek = active;
    getEl('thisWeekPill').classList.toggle('active', active);
    getEl('thisWeekPill').setAttribute('aria-pressed', String(active));
  }

  function setTypeFilterUI(selectedType) {
    document.querySelectorAll('[data-type-filter]').forEach((button) => {
      const isSelected = button.dataset.typeFilter === selectedType;
      button.classList.toggle('active', isSelected);
      button.setAttribute('aria-pressed', String(isSelected));
    });
  }

  function clearFilterValues() {
    filters.type = 'all';
    filters.category = 'all';
    filters.search = '';

    getEl('searchInput').value = '';
    getEl('clearSearchBtn').classList.add('hidden');
    getEl('filterCategoryValue').textContent = 'All Categories';
    closeCategoryMenu(false);
    clearDateRangeInputs();
    setThisWeekActive(false);
    setTypeFilterUI('all');
  }

  function resetFilters() {
    clearFilterValues();
    renderHistory();
  }

  // =========================================================================
  // 16. Goal and budget screen
  // =========================================================================
  function syncGoalInputs() {
    getEl('goalTitleInput').value = state.goal.title || '';
    getEl('goalAmountInput').value = state.goal.targetAmount > 0 ? String(state.goal.targetAmount) : '';
    getEl('goalDateInput').value = state.goal.targetDate || '';
    getEl('budgetLimitInput').value = state.monthlyBudget > 0 ? String(state.monthlyBudget) : '';
  }

  const GOAL_BADGES = {
    reached: { label: 'Reached', tone: 'success' },
    'no-date': { label: 'No Date', tone: 'warn' },
    overdue: { label: 'Overdue', tone: 'danger' },
    today: { label: 'Due Today', tone: 'warn' },
    future: { label: 'Active', tone: '' },
  };

  function renderGoalCard(totals, goalInfo) {
    const statusPill = getEl('goalStatusPill');
    const goalVisualCard = getEl('goalVisualCard');

    if (!goalInfo.hasGoal) {
      statusPill.textContent = 'Not set';
      statusPill.className = 'pill-badge';
      goalVisualCard.innerHTML =
        '<p class="goal-sub">Enter a target rupee amount and target date below to start tracking your goal.</p>';
      return;
    }

    let paceMessage = `Set a target date • ${formatRupees(goalInfo.remaining)} remaining`;

    if (goalInfo.status === 'reached') {
      paceMessage = `Target reached! You saved ${formatRupees(totals.savedTowardGoal)}.`;
    } else if (goalInfo.status === 'overdue') {
      paceMessage = `Target date passed: ${formatRupees(goalInfo.remaining)} remaining`;
    } else if (goalInfo.status === 'today') {
      paceMessage = `Due today: ${formatRupees(goalInfo.remaining)} remaining`;
    } else if (goalInfo.status === 'future') {
      paceMessage = `Save ${formatRupees(goalInfo.dailyNeeded)}/day for ${formatDays(goalInfo.daysLeft)}`;
    }

    const badge = GOAL_BADGES[goalInfo.status] || GOAL_BADGES.future;
    statusPill.textContent = badge.label;
    statusPill.className = `pill-badge ${badge.tone}`.trim();

    const fillWidth = Math.min(100, totals.goalProgressPct);
    goalVisualCard.innerHTML = `
      <div class="section-head">
        <span class="goal-name">${escapeHtml(state.goal.title || 'Savings Goal')}</span>
        <span class="goal-name tabular-nums">${totals.goalProgressPct.toFixed(1)}%</span>
      </div>
      <div class="progress-track mb-sm">
        <div class="progress-fill ${goalInfo.reached ? 'success' : ''}" style="width:${fillWidth}%"></div>
      </div>
      <p class="goal-sub tabular-nums">Saved <strong>${escapeHtml(formatRupees(totals.savedTowardGoal))}</strong> of ${escapeHtml(formatRupees(goalInfo.targetAmount))} • ${escapeHtml(paceMessage)}</p>
    `;
  }

  function renderBudgetCard(budget) {
    const budgetPill = getEl('budgetStatusPill');
    const budgetSummary = getEl('budgetSummaryBlock');

    if (!budget.hasBudget) {
      budgetPill.textContent = 'Not set';
      budgetPill.className = 'pill-badge';
      budgetSummary.innerHTML =
        '<p class="goal-sub">Set an optional monthly spending limit to get early warnings before overspending.</p>';
      return;
    }

    let tone = 'success';
    let label = 'On Track';
    if (budget.state === 'over') {
      tone = 'danger';
      label = 'Over Budget';
    } else if (budget.state === 'warn') {
      tone = 'warn';
      label = 'Warning';
    }

    budgetPill.textContent = label;
    budgetPill.className = `pill-badge ${tone}`;
    budgetSummary.innerHTML = `
      <div class="section-head mb-xs">
        <span class="goal-sub tabular-nums">This month: <strong>${escapeHtml(formatRupees(budget.spent))}</strong> / ${escapeHtml(formatRupees(budget.limit))}</span>
        <span class="meta-text tabular-nums">${budget.pct}%</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${tone}" style="width:${Math.min(100, budget.pct)}%"></div>
      </div>
    `;
  }

  function renderMilestonesCard(totals, streak) {
    const badges = getMilestonesList(totals, streak);

    getEl('milestonesBlock').innerHTML = `
      <div class="streak-row">
        <span class="goal-name">Current No-Spend Streak</span>
        <span class="pill-badge success tabular-nums">${formatDays(streak)}</span>
      </div>
      <div class="milestone-grid">
        ${badges
          .map(
            (badge) => `
              <div class="milestone-chip ${badge.unlocked ? 'unlocked' : ''}">
                ${badge.unlocked ? '✓ ' : '○ '}${escapeHtml(badge.label)}
              </div>
            `
          )
          .join('')}
      </div>
    `;
  }

  function renderGoalView(todayISO = getTodayISO()) {
    const { totals, goalInfo, budget, streak } = getMoneySnapshot(state, todayISO);

    renderGoalCard(totals, goalInfo);
    renderBudgetCard(budget);
    renderMilestonesCard(totals, streak);
  }

  function handleGoalFormSubmit(event) {
    event.preventDefault();

    const title = cleanText(getEl('goalTitleInput').value, 60) || 'Savings Goal';
    const targetAmount = parsePositiveRupees(getEl('goalAmountInput').value);
    const targetDate = getEl('goalDateInput').value.trim();

    if (!targetAmount) {
      setFieldError('goalError', 'Enter a positive target amount greater than ₹0.');
      return;
    }
    if (!isValidCalendarDate(targetDate)) {
      setFieldError('goalError', 'Choose a valid target calendar date.');
      return;
    }

    setFieldError('goalError', '');
    state.goal = { title, targetAmount, targetDate };
    getEl('goalTitleInput').value = title;
    getEl('goalAmountInput').value = String(targetAmount);
    saveChanges('Savings goal updated');
  }

  function handleBudgetFormSubmit(event) {
    event.preventDefault();

    const budgetInput = getEl('budgetLimitInput');
    const rawValue = budgetInput.value.trim();

    if (!rawValue) {
      state.monthlyBudget = 0;
      setFieldError('budgetError', '');
      saveChanges('Monthly budget cleared');
      return;
    }

    const limit = parsePositiveRupees(rawValue);
    if (!limit) {
      setFieldError('budgetError', 'Enter a positive monthly budget or leave blank to clear.');
      return;
    }

    setFieldError('budgetError', '');
    state.monthlyBudget = limit;
    budgetInput.value = String(limit);
    saveChanges('Monthly budget saved');
  }

  // =========================================================================
  // 17. Add / edit entry dialog
  // =========================================================================
  function renderEntryCategories() {
    const list = modalEntryType === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!list.includes(modalSelectedCategory) && modalSelectedCategory !== '__custom__') {
      modalSelectedCategory = list[0];
    }

    const pills = list.map((category) => {
      const active = modalSelectedCategory === category;
      return `
        <button type="button" class="cat-select-pill ${active ? 'active' : ''}" data-cat="${escapeHtml(category)}" aria-pressed="${active}">
          ${escapeHtml(category)}
        </button>
      `;
    });

    const isCustom = modalSelectedCategory === '__custom__';
    pills.push(
      `<button type="button" class="cat-select-pill ${isCustom ? 'active' : ''}" data-cat="__custom__" aria-pressed="${isCustom}">Custom</button>`
    );

    getEl('entryCategoryPills').innerHTML = pills.join('');
    getEl('entryCustomCategory').classList.toggle('hidden', !isCustom);
  }

  function setModalEntryType(type) {
    setFieldError('entryError', '');
    modalEntryType = type === 'in' ? 'in' : 'out';
    document.querySelectorAll('[data-entry-type]').forEach((button) => {
      const active = button.dataset.entryType === modalEntryType;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const defaults = modalEntryType === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!defaults.includes(modalSelectedCategory) && modalSelectedCategory !== '__custom__') {
      modalSelectedCategory = defaults[0];
    }
    renderEntryCategories();
  }

  function openEntryModal(entry = null, defaultType = 'out') {
    rememberTriggerFocus();
    setFieldError('entryError', '');

    if (entry) {
      editingEntryId = entry.id;
      getEl('entryModalTitle').textContent = 'Edit Entry';
      getEl('saveEntryBtn').textContent = 'Update Entry';
      getEl('entryModalDeleteBtn').classList.remove('hidden');
      getEl('entryAmountInput').value = String(entry.amount);
      getEl('entryDateInput').value = entry.date;
      getEl('entryNoteInput').value = entry.note || '';

      const list = entry.type === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      if (list.includes(entry.category)) {
        modalSelectedCategory = entry.category;
        getEl('entryCustomCategory').value = '';
      } else {
        modalSelectedCategory = '__custom__';
        getEl('entryCustomCategory').value = entry.category;
      }
      setModalEntryType(entry.type);
    } else {
      editingEntryId = null;
      getEl('entryModalTitle').textContent = 'Add Entry';
      getEl('saveEntryBtn').textContent = 'Save Entry';
      getEl('entryModalDeleteBtn').classList.add('hidden');
      getEl('entryAmountInput').value = '';
      getEl('entryDateInput').value = getTodayISO();
      getEl('entryNoteInput').value = '';
      getEl('entryCustomCategory').value = '';
      modalSelectedCategory = defaultType === 'in' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0];
      setModalEntryType(defaultType);
    }

    showModalBackdrop('entryModalBackdrop');
    setTimeout(() => getEl('entryAmountInput').focus(), 40);
  }

  function closeEntryModal(restoreFocus = true, immediate = false) {
    editingEntryId = null;
    closeModalBackdrop('entryModalBackdrop', restoreFocus, immediate);
  }

  // Move focus to a safe button if the re-rendered row disappeared.
  function focusFallbackAfterListUpdate() {
    const active = document.activeElement;
    // A button inside a closing dialog is about to disappear, so it cannot keep focus.
    const activeIsSafe =
      active &&
      active !== document.body &&
      active.isConnected &&
      !active.closest('.hidden, .modal-backdrop.is-closing');
    if (activeIsSafe) return;
    if (currentView === 'history') getEl('historyAddBtn').focus();
    else if (currentView === 'home') getEl('qaAddOut').focus();
  }

  function findVisibleEntryTarget(entryId) {
    const candidates = document.querySelectorAll('[data-edit-id], [data-entry-id][tabindex]');
    for (const element of candidates) {
      if (element.closest('.hidden')) continue;
      if (element.dataset.editId === entryId || element.dataset.entryId === entryId) {
        return element;
      }
    }
    return null;
  }

  function deleteEntry(id) {
    state.entries = state.entries.filter((entry) => entry.id !== id);
    saveChanges('Entry deleted');
    focusFallbackAfterListUpdate();
  }

  function handleEntryFormSubmit(event) {
    event.preventDefault();
    if (getEl('entryModalBackdrop').classList.contains('is-closing')) return;

    const category =
      modalSelectedCategory === '__custom__' ? getEl('entryCustomCategory').value : modalSelectedCategory;

    const check = validateEntryInput({
      type: modalEntryType,
      amount: getEl('entryAmountInput').value,
      category,
      date: getEl('entryDateInput').value,
      note: getEl('entryNoteInput').value,
    });

    if (!check.ok) {
      setFieldError('entryError', check.error);
      return;
    }

    setFieldError('entryError', '');
    const savedId = editingEntryId || newEntryId();
    const wasEditing = Boolean(editingEntryId);

    if (wasEditing) {
      state.entries = state.entries.map((item) => (item.id === savedId ? { ...item, ...check.value } : item));
    } else {
      state.entries.unshift({
        id: savedId,
        ...check.value,
        createdAt: new Date().toISOString(),
      });
    }

    const saved = saveState();
    cancelCoachRequest();
    renderAll();
    closeEntryModal(false);

    // Keep keyboard focus on the edited row, or fall back cleanly.
    const targetRow = wasEditing ? findVisibleEntryTarget(savedId) : null;
    if (targetRow instanceof HTMLElement) {
      targetRow.focus();
      lastFocusedEl = null;
    } else {
      restoreTriggerFocus();
      focusFallbackAfterListUpdate();
    }
    showSaveToast(saved, wasEditing ? 'Entry updated' : 'Entry added');
  }

  // =========================================================================
  // 18. AI coach screen
  // =========================================================================
  function setCoachBadgeState(label, tone = '') {
    const nextClass = tone ? `pill-badge ${tone}` : 'pill-badge';
    ['coachModeBadge', 'coachFsBadge'].forEach((id) => {
      const badge = getEl(id);
      if (!badge) return;
      badge.textContent = label;
      badge.className = nextClass;
    });
  }

  function setCoachBusy(isBusy) {
    const reviewButton = getEl('askCoachBtn');
    const sendButton = getEl('sendCoachQuestionBtn');
    if (reviewButton) {
      reviewButton.disabled = isBusy;
      reviewButton.textContent = isBusy ? 'Analyzing...' : 'Full Review';
    }
    if (sendButton) sendButton.disabled = isBusy;
  }

  function resizeCoachInput() {
    const input = getEl('coachQuestionInput');
    if (!input) return;
    if (!input.value) {
      input.style.height = '';
      return;
    }
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
  }

  function buildCoachWelcomeText(context) {
    if (context.totals.totalEntryCount === 0 && !context.goal.hasGoal && !context.monthlyBudget.hasBudget) {
      return 'Hi! Add a few money entries, a budget, or a savings goal first, then ask me anything about your finances.';
    }

    let goalPart = 'your savings plan';
    if (context.goal.hasGoal) {
      const goalTitle = context.goal.title || 'savings';
      goalPart = `your ${goalTitle} goal (${context.totals.goalProgressPct}%)`;
    }
    return `I can see your live MoneyWise data (${formatCount(context.entries.length, 'entry', 'entries')}, balance ${formatRupees(context.totals.balance)}, ${formatCount(context.spendingByCategory.length, 'spending category', 'spending categories')}, and ${goalPart}). Ask me any personal finance question!`;
  }

  // Turn **bold** pieces into <strong> tags without using innerHTML.
  function renderFormattedAdvice(container, text) {
    container.textContent = '';
    const safeText = typeof text === 'string' ? text : '';
    const parts = safeText.split(/(\*\*[^*\n]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        container.appendChild(strong);
      } else if (part) {
        container.appendChild(document.createTextNode(part));
      }
    }
  }

  function createCoachMessageElement(role, text, metaLabel = '', isLoading = false) {
    const wrapper = document.createElement('div');
    wrapper.classList.add('coach-msg', `coach-msg-${role}`);
    if (isLoading) wrapper.classList.add('coach-msg-loading');

    const bubble = document.createElement('p');
    bubble.className = 'coach-bubble';
    renderFormattedAdvice(bubble, text);
    wrapper.appendChild(bubble);

    if (metaLabel) {
      const meta = document.createElement('span');
      meta.className = 'coach-msg-meta';
      meta.textContent = metaLabel;
      wrapper.appendChild(meta);
    }

    return wrapper;
  }

  function plainCoachText(text, maxLength) {
    if (typeof text !== 'string') return '';
    return cleanText(text.replace(/\s+/g, ' ').replace(/\*\*/g, ''), maxLength);
  }

  function getCoachChatTitle(chat) {
    const firstQuestion = chat.messages.find((message) => message.role === 'user');
    return plainCoachText(firstQuestion ? firstQuestion.text : '', 80) || 'MoneyWise AI chat';
  }

  function getCoachChatPreview(chat) {
    const lastMessage = chat.messages[chat.messages.length - 1];
    return lastMessage ? plainCoachText(lastMessage.text, 160) : '';
  }

  function renderCoachHistoryList() {
    const list = getEl('coachHistoryList');
    if (!list) return;

    list.textContent = '';

    if (coachChats.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'coach-history-empty';
      empty.textContent = 'No saved chats yet. Ask the AI a question and it will appear here.';
      list.appendChild(empty);
      return;
    }

    for (const chat of coachChats) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'coach-history-item';
      if (chat.id === activeCoachChatId) {
        button.classList.add('active');
        button.setAttribute('aria-current', 'true');
      }

      const top = document.createElement('span');
      top.className = 'coach-history-item-top';

      const title = document.createElement('span');
      title.className = 'coach-history-item-title';
      title.textContent = getCoachChatTitle(chat);

      const time = document.createElement('span');
      time.className = 'coach-history-item-time';
      time.textContent = formatCoachChatTimestamp(chat.updatedAt);

      const preview = document.createElement('span');
      preview.className = 'coach-history-item-preview';
      preview.textContent = getCoachChatPreview(chat);

      top.appendChild(title);
      top.appendChild(time);
      button.appendChild(top);
      button.appendChild(preview);
      button.addEventListener('click', () => openCoachChatFromHistory(chat.id));
      list.appendChild(button);
    }
  }

  function openCoachHistory() {
    if (!isVisible('coachChatOverlay')) return false;
    const layer = getEl('coachHistoryLayer');
    if (!layer) return false;
    if (!layer.classList.contains('hidden')) return true;

    renderCoachHistoryList();
    layer.classList.remove('hidden');
    const list = getEl('coachHistoryList');
    if (list) list.scrollTop = 0;
    const closeButton = getEl('closeCoachHistoryBtn');
    if (closeButton) closeButton.focus();
    return true;
  }

  function closeCoachHistory(restoreFocus = true) {
    if (newChatPressTimer) {
      clearTimeout(newChatPressTimer);
      newChatPressTimer = null;
    }
    suppressNewChatClick = false;

    const layer = getEl('coachHistoryLayer');
    if (!layer || layer.classList.contains('hidden')) return;
    layer.classList.add('hidden');
    if (restoreFocus) {
      // Wait for the tap's click default so focus is not dropped on the body.
      const trigger = getEl('clearCoachChatBtn');
      if (trigger) window.setTimeout(() => trigger.focus(), 0);
    }
  }

  function openCoachChatFromHistory(chatId) {
    const chat = coachChats.find((item) => item.id === chatId);
    if (!chat) return;

    cancelCoachRequest();
    activeCoachChatId = chat.id;
    coachChatHistory = chat.messages.map((message) => ({ ...message }));
    closeCoachHistory(false);
    renderCoachView();

    if (isTouchPointer()) {
      const backButton = getEl('closeCoachChatBtn');
      if (backButton) backButton.focus();
    } else {
      const input = getEl('coachQuestionInput');
      if (input) input.focus();
    }
  }

  // Keep the open chat in browser storage after every new message.
  function persistActiveCoachChat() {
    if (coachChatHistory.length === 0) return;
    if (!activeCoachChatId) activeCoachChatId = newEntryId();

    let chat = coachChats.find((item) => item.id === activeCoachChatId);
    if (!chat) {
      chat = { id: activeCoachChatId, messages: [], updatedAt: '' };
    }

    chat.messages = coachChatHistory.map((message) => ({ ...message }));
    chat.updatedAt = new Date().toISOString();
    coachChats = [chat, ...coachChats.filter((item) => item.id !== chat.id)].slice(0, MAX_SAVED_COACH_CHATS);
    if (!saveCoachChatList(coachChats)) {
      showToast('Chat saved in memory only: browser storage is full or blocked.');
    }
  }

  function clearSavedCoachChats() {
    // Clear the screen chat too, so an answer in flight cannot recreate a chat.
    startNewCoachChat();
    coachChats = [];
    try {
      localStorage.removeItem(COACH_CHATS_KEY);
    } catch {
      // Storage is unavailable; the in-memory list is cleared anyway.
    }
  }

  function renderCoachThread(context) {
    const thread = getEl('coachChatThread');
    if (!thread) return;

    thread.textContent = '';

    if (coachChatHistory.length === 0 && !coachLoading) {
      thread.appendChild(createCoachMessageElement('assistant', buildCoachWelcomeText(context), 'Context Ready'));
      return;
    }

    for (const message of coachChatHistory) {
      thread.appendChild(createCoachMessageElement(message.role, message.text, message.badge || ''));
    }

    if (coachLoading) {
      thread.appendChild(createCoachMessageElement('assistant', 'Analyzing your MoneyWise numbers...', 'Thinking', true));
    }

    const scrollBox = thread.closest('.coach-fs-body') || thread;
    scrollBox.scrollTop = scrollBox.scrollHeight;
  }

  function renderCoachView(summary = buildCoachSummary(state, getTodayISO()), precomputedContext = null) {
    const todayISO = getTodayISO();
    const context = precomputedContext || buildCoachContext(state, todayISO);
    const goalWord = context.goal.hasGoal ? 'Goal synced' : 'No goal yet';
    const budgetWord = context.monthlyBudget.hasBudget ? 'Budget synced' : 'No budget';
    // One count for the whole screen: the entries inside the shared snapshot.
    const sharedEntryCount = formatCount(context.entries.length, 'entry', 'entries');
    const statusText = `${sharedEntryCount} • ${goalWord} • ${budgetWord}`;
    const previewElement = getEl('coachSummaryPreview');
    const countElement = getEl('coachSummaryCount');
    const cardPreview = getEl('coachCardPreview');
    const cardPreviewText = getEl('coachCardPreviewText');

    ['coachContextStatus', 'coachFsStatus'].forEach((id) => {
      const element = getEl(id);
      if (element) element.textContent = statusText;
    });

    if (previewElement) {
      const omittedText = context.omittedOlderEntries > 0 ? ` (${formatCount(context.omittedOlderEntries, 'older entry', 'older entries')} omitted)` : '';
      previewElement.textContent =
        `${summary}\n\nFull snapshot shared when you ask: ${formatCount(context.entries.length, 'entry', 'entries')}${omittedText}, ${formatCount(context.spendingByCategory.length, 'expense category', 'expense categories')}, ${formatCount(context.incomeByCategory.length, 'income category', 'income categories')}, ${formatCount(context.smartAlerts.length, 'smart alert', 'smart alerts')}, and ${formatCount(context.milestones.length, 'milestone', 'milestones')}.`;
    }

    if (countElement) {
      countElement.textContent = `${sharedEntryCount} • ${summary.length} / ${MAX_SUMMARY_CHARS}`;
    }

    if (cardPreview && cardPreviewText) {
      let latestReply = '';
      for (let index = coachChatHistory.length - 1; index >= 0; index -= 1) {
        if (coachChatHistory[index].role === 'assistant') {
          latestReply = coachChatHistory[index].text.replace(/\*\*/g, '');
          break;
        }
      }
      cardPreview.classList.toggle('hidden', !latestReply);
      cardPreviewText.textContent = latestReply;
    }

    renderCoachThread(context);
  }

  function openCoachChat(options = {}) {
    const overlay = getEl('coachChatOverlay');
    if (!overlay) return;
    const wasClosed = overlay.classList.contains('hidden');
    if (wasClosed) {
      rememberTriggerFocus();
      overlay.classList.remove('hidden');
      syncBodyModalLock();
    }
    renderCoachView(options.summary, options.context);
    resizeCoachInput();
    // On phones, focusing the box would pop the keyboard over the chat as it opens.
    // Wait for the user to tap the box instead.
    if (options.focusInput !== false && !isTouchPointer()) {
      const input = getEl('coachQuestionInput');
      if (input) input.focus();
    } else if (wasClosed) {
      // Focus the back button so the phone keyboard does not pop over the answer.
      const closeButton = getEl('closeCoachChatBtn');
      if (closeButton) closeButton.focus();
    }
  }

  function closeCoachChat(restoreFocus = true) {
    const overlay = getEl('coachChatOverlay');
    if (!overlay || overlay.classList.contains('hidden')) return;
    closeCoachHistory(false);
    overlay.classList.add('hidden');
    syncBodyModalLock();
    if (restoreFocus) restoreTriggerFocus();
  }

  // Stop an answer that is still on its way. The open chat stays untouched.
  function cancelCoachRequest() {
    coachRequestSeq += 1;
    if (coachAbortController) {
      coachAbortController.abort();
      coachAbortController = null;
    }
    coachLoading = false;
    setFieldError('coachError', '');
    setCoachBusy(false);
    setCoachBadgeState('Ready');
  }

  // Add one message and keep the conversation at the saved size limit.
  function addCoachMessage(message) {
    coachChatHistory.push(message);
    if (coachChatHistory.length > MAX_CHAT_MESSAGES) {
      coachChatHistory = coachChatHistory.slice(-MAX_CHAT_MESSAGES);
    }
  }

  // Start a fresh conversation on this screen. Saved chats stay in storage.
  function startNewCoachChat() {
    cancelCoachRequest();
    coachChatHistory = [];
    activeCoachChatId = null;
  }

  async function submitCoachQuestion(rawQuestion, displayQuestion = rawQuestion) {
    if (coachLoading) return;
    const question = cleanText(rawQuestion, MAX_QUESTION_CHARS);
    if (!question) {
      setFieldError('coachError', 'Type a personal finance question or pick a quick topic above.');
      const input = getEl('coachQuestionInput');
      if (input) input.focus();
      return;
    }

    setFieldError('coachError', '');
    const requestId = ++coachRequestSeq;
    const todayISO = getTodayISO();
    const payload = buildCoachPayload(state, question, coachChatHistory, todayISO);
    const label = cleanText(displayQuestion, MAX_QUESTION_CHARS) || question;
    addCoachMessage({ role: 'user', text: label });
    persistActiveCoachChat();

    coachLoading = true;
    const inputElement = getEl('coachQuestionInput');
    if (inputElement && rawQuestion === inputElement.value) inputElement.value = '';
    setCoachBusy(true);
    setCoachBadgeState('Thinking');
    openCoachChat({ focusInput: false, summary: payload.summary, context: payload.context });

    const controller = new AbortController();
    coachAbortController = controller;
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(COACH_URL, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      const adviceText = data && typeof data.advice === 'string' ? cleanText(data.advice, MAX_COACH_MESSAGE_CHARS) : '';
      if (!adviceText) {
        throw new Error('Empty advice response');
      }
      if (requestId !== coachRequestSeq) return;

      addCoachMessage({ role: 'assistant', text: adviceText, badge: 'AI Coach' });
      persistActiveCoachChat();
      setCoachBadgeState('AI Coach', 'success');
    } catch {
      if (requestId !== coachRequestSeq) return;

      const offlineReply = buildOfflineFinanceReply(state, question, todayISO);
      addCoachMessage({ role: 'assistant', text: offlineReply, badge: 'Offline Mode' });
      persistActiveCoachChat();
      setCoachBadgeState('Offline Mode', 'warn');
    } finally {
      clearTimeout(timeoutId);
      if (coachAbortController === controller) coachAbortController = null;
      if (requestId === coachRequestSeq) {
        coachLoading = false;
        setCoachBusy(false);
        renderCoachView(buildCoachSummary(state, getTodayISO()));
      }
    }
  }

  // =========================================================================
  // 19. Settings screen
  // =========================================================================
  function renderSettingsView() {
    applyTheme(state.theme);
    const notificationsButton = getEl('notificationsToggleBtn');
    notificationsButton.classList.toggle('active', state.notificationsEnabled);
    notificationsButton.setAttribute('aria-checked', String(state.notificationsEnabled));
  }

  function handleExportData() {
    const json = buildBackupJSON(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `moneywise-backup-${getTodayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup exported');
  }

  function confirmAndApplyBackup(report) {
    const imported = report.state;
    const applyImported = () => {
      state = imported;
      applyStateAndRefresh('Backup imported');
    };

    // Some rows were invalid. Ask before replacing current data.
    if (report.droppedEntries > 0) {
      let message =
        `This backup has ${formatCount(report.totalEntries, 'entry', 'entries')}. ` +
        `Valid: ${report.keptEntries}. Invalid: ${report.droppedEntries}. ` +
        'Importing will keep the valid entries and replace your current entries, goal, and budget.';
      let confirmLabel = 'Import Valid Entries';

      if (report.keptEntries === 0) {
        message =
          'No entries in this backup are valid. ' +
          'Importing will replace your current entries, goal, and budget with this file.';
        confirmLabel = 'Import Empty';
      }

      openConfirmDialog({
        title: 'Invalid Entries Found',
        message,
        confirmLabel,
        onConfirm: applyImported,
      });
      return;
    }

    // An empty backup is valid, so confirm before replacing existing records.
    if (imported.entries.length === 0 && hasFinancialData(state)) {
      openConfirmDialog({
        title: 'Import Empty Backup',
        message:
          'This backup has no entries. Importing it will replace your current entries, goal, and budget with this file.',
        confirmLabel: 'Import Empty',
        onConfirm: applyImported,
      });
      return;
    }

    applyImported();
  }

  function handleImportFileChange(event) {
    setFieldError('importError', '');
    const file = event.target.files ? event.target.files[0] : null;
    if (!file) return;

    const failImport = (message) => {
      setFieldError('importError', message);
      event.target.value = '';
    };

    if (file.size > MAX_IMPORT_BYTES) {
      failImport('Backup file must be 2 MB or smaller.');
      return;
    }

    const isJsonExtension = file.name.toLowerCase().endsWith('.json');
    const isJsonMime = Boolean(file.type && file.type.includes('json'));
    if (!isJsonExtension && !isJsonMime) {
      failImport('Backup file must be JSON.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const report = readBackupJSON(content);
      if (!report) {
        failImport('Backup file is invalid or unsupported. Nothing was imported.');
        return;
      }

      event.target.value = '';
      confirmAndApplyBackup(report);
    };
    reader.onerror = () => failImport('Backup file could not be read.');
    reader.readAsText(file);
  }

  function handleLoadSampleData() {
    openConfirmDialog({
      title: 'Load Sample Student Data',
      message: 'Replace current records with Kabir’s sample pocket money dataset?',
      confirmLabel: 'Load Sample',
      onConfirm: () => {
        const savedTheme = state.theme;
        const savedNotifications = state.notificationsEnabled;
        state = createSampleState(getTodayISO());
        state.theme = savedTheme;
        state.notificationsEnabled = savedNotifications;
        applyStateAndRefresh('Sample data loaded');
      },
    });
  }

  function handleClearAllData() {
    openConfirmDialog({
      title: 'Clear All Data',
      message: 'This removes all saved entries, your goal, monthly budget, and AI chat history from this browser.',
      confirmLabel: 'Clear Everything',
      onConfirm: () => {
        clearSavedCoachChats();
        state = createEmptyState(state.theme, state.notificationsEnabled);
        applyStateAndRefresh('All data cleared');
      },
    });
  }

  // =========================================================================
  // 20. Event listeners and start-up
  // =========================================================================
  function bindNavigationEvents() {
    window.addEventListener(
      'scroll',
      () => getEl('appHeader').classList.toggle('scrolled', window.scrollY > 8),
      { passive: true }
    );

    document.querySelectorAll('[data-nav]').forEach((element) => {
      element.addEventListener('click', (event) => {
        event.preventDefault();
        setActiveView(element.dataset.nav);
      });
    });

    // Lock wheel and touch scrolling on overlay containers without blocking page scroll.
    ['alertsBackdrop', 'alertsPanel', 'welcomeOverlay', 'tourOverlay', 'entryModalBackdrop', 'confirmModalBackdrop', 'coachChatOverlay'].forEach(
      (id) => {
        const overlay = getEl(id);
        if (!overlay) return;
        overlay.addEventListener('wheel', (event) => blockBackgroundScroll(event, event.deltaY), {
          passive: false,
        });
        overlay.addEventListener(
          'touchstart',
          (event) => {
            if (event.touches.length === 1) touchStartY = event.touches[0].clientY;
          },
          { passive: true }
        );
        overlay.addEventListener(
          'touchmove',
          (event) => {
            if (event.touches.length !== 1) return;
            const deltaY = touchStartY - event.touches[0].clientY;
            touchStartY = event.touches[0].clientY;
            blockBackgroundScroll(event, deltaY);
          },
          { passive: false }
        );
      }
    );

    window.addEventListener('popstate', (event) => {
      closeOnboardingBeforeRoute();
      const target = resolveRouteFromLocation(window.location.pathname, window.location.hash, event.state);
      setActiveView(target, { historyMode: window.location.href.includes('#') ? 'replace' : 'none' });
    });

    window.addEventListener('hashchange', () => {
      closeOnboardingBeforeRoute();
      const target = resolveRouteFromLocation(window.location.pathname, window.location.hash, window.history.state);
      if (target === currentView && !window.location.href.includes('#')) return;
      setActiveView(target, { historyMode: 'replace' });
    });

    getEl('alertsToggleBtn').addEventListener('click', () => {
      if (isVisible('alertsPanel')) closeAlertsPopover(true);
      else openAlertsPopover();
    });
    getEl('closeAlertsBtn').addEventListener('click', () => closeAlertsPopover(true));
    getEl('alertsBackdrop').addEventListener('click', () => closeAlertsPopover(true));
  }

  function bindSettingsEvents() {
    document.querySelectorAll('[data-theme-mode]').forEach((button) => {
      button.addEventListener('click', () => setThemeMode(button.dataset.themeMode));
    });

    if (typeof window.matchMedia === 'function') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemThemeChange = () => {
        if (state.theme === 'system') applyTheme(state.theme);
      };
      if (typeof mediaQuery.addEventListener === 'function') mediaQuery.addEventListener('change', onSystemThemeChange);
      else if (typeof mediaQuery.addListener === 'function') mediaQuery.addListener(onSystemThemeChange);
    }

    getEl('notificationsToggleBtn').addEventListener('click', () => {
      state.notificationsEnabled = !state.notificationsEnabled;
      const saved = saveState();
      renderAll();
      showSaveToast(saved, state.notificationsEnabled ? 'Alert badge shown' : 'Alert badge hidden');
    });

    getEl('exportDataBtn').addEventListener('click', handleExportData);
    getEl('importDataBtn').addEventListener('click', () => getEl('importDataInput').click());
    getEl('importDataInput').addEventListener('change', handleImportFileChange);
    getEl('settingsSampleBtn').addEventListener('click', handleLoadSampleData);
    getEl('settingsResetBtn').addEventListener('click', handleClearAllData);
  }

  function bindEntryModalEvents() {
    getEl('qaAddOut').addEventListener('click', () => openEntryModal(null, 'out'));
    getEl('qaAddIn').addEventListener('click', () => openEntryModal(null, 'in'));
    getEl('historyAddBtn').addEventListener('click', () => openEntryModal(null, 'out'));
    getEl('closeEntryModalBtn').addEventListener('click', () => closeEntryModal(true));
    getEl('cancelEntryModalBtn').addEventListener('click', () => closeEntryModal(true));

    getEl('entryModalBackdrop').addEventListener('click', (event) => {
      if (event.target === getEl('entryModalBackdrop')) closeEntryModal(true);
    });

    getEl('entryForm').addEventListener('input', () => setFieldError('entryError', ''));
    getEl('entryForm').addEventListener('submit', handleEntryFormSubmit);

    document.querySelectorAll('[data-entry-type]').forEach((button) => {
      button.addEventListener('click', () => setModalEntryType(button.dataset.entryType));
    });

    getEl('entryCategoryPills').addEventListener('click', (event) => {
      const button = event.target.closest('.cat-select-pill');
      if (!button) return;
      setFieldError('entryError', '');
      modalSelectedCategory = button.dataset.cat;
      renderEntryCategories();
      if (modalSelectedCategory === '__custom__') getEl('entryCustomCategory').focus();
    });

    getEl('entryModalDeleteBtn').addEventListener('click', () => {
      if (!editingEntryId) return;
      const targetId = editingEntryId;
      // Keep the original page button saved so cancelling Delete returns focus there.
      closeEntryModal(false);
      confirmDeleteEntry(targetId);
    });
  }

  function bindHistoryFilterEvents() {
    getEl('searchInput').addEventListener('input', (event) => {
      filters.search = event.target.value;
      getEl('clearSearchBtn').classList.toggle('hidden', !filters.search);
      renderHistory();
    });

    getEl('clearSearchBtn').addEventListener('click', () => {
      filters.search = '';
      getEl('searchInput').value = '';
      getEl('clearSearchBtn').classList.add('hidden');
      renderHistory();
    });

    document.querySelectorAll('[data-type-filter]').forEach((button) => {
      button.addEventListener('click', () => {
        filters.type = button.dataset.typeFilter;
        setTypeFilterUI(filters.type);
        renderHistory();
      });
    });

    getEl('thisWeekPill').addEventListener('click', () => {
      const nextActive = !filters.thisWeek;
      setThisWeekActive(nextActive);
      if (nextActive) clearDateRangeInputs();
      renderHistory();
    });

    getEl('toggleFiltersBtn').addEventListener('click', () => {
      const panel = getEl('filterPanel');
      panel.classList.toggle('hidden');
      const isOpen = !panel.classList.contains('hidden');
      getEl('toggleFiltersBtn').classList.toggle('active', isOpen);
      getEl('toggleFiltersBtn').setAttribute('aria-expanded', String(isOpen));
      if (!isOpen) closeCategoryMenu(false);
    });

    getEl('filterCategoryBtn').addEventListener('click', () => {
      if (isVisible('filterCategoryMenu')) closeCategoryMenu(false);
      else openCategoryMenu();
    });

    getEl('filterCategoryMenu').addEventListener('click', (event) => {
      const option = event.target.closest('.select-option');
      if (!option) return;
      filters.category = option.dataset.value;
      closeCategoryMenu(true);
      renderHistory();
    });

    getEl('filterCategoryWrap').addEventListener('keydown', handleCategoryMenuKeydown);
    getEl('filterCategoryWrap').addEventListener('focusout', (event) => {
      const wrap = getEl('filterCategoryWrap');
      if (wrap && !wrap.contains(event.relatedTarget)) closeCategoryMenu(false);
    });

    document.addEventListener('click', (event) => {
      const wrap = getEl('filterCategoryWrap');
      const label = getEl('filterCategoryLabel');
      const clickedInside = (wrap && wrap.contains(event.target)) || event.target === label;
      if (!clickedInside) closeCategoryMenu(false);
    });

    getEl('filterFromDate').addEventListener('change', (event) => {
      filters.fromDate = event.target.value;
      getEl('filterToDate').min = isValidCalendarDate(filters.fromDate) ? filters.fromDate : '';
      if (filters.fromDate) setThisWeekActive(false);
      renderHistory();
    });

    getEl('filterToDate').addEventListener('change', (event) => {
      filters.toDate = event.target.value;
      getEl('filterFromDate').max = isValidCalendarDate(filters.toDate) ? filters.toDate : '';
      if (filters.toDate) setThisWeekActive(false);
      renderHistory();
    });

    getEl('resetFiltersBtn').addEventListener('click', resetFilters);
  }

  function bindGoalAndCoachEvents() {
    getEl('goalForm').addEventListener('input', () => setFieldError('goalError', ''));
    getEl('budgetForm').addEventListener('input', () => setFieldError('budgetError', ''));
    getEl('goalForm').addEventListener('submit', handleGoalFormSubmit);
    getEl('budgetForm').addEventListener('submit', handleBudgetFormSubmit);

    getEl('openCoachChatBtn').addEventListener('click', () => openCoachChat());
    getEl('closeCoachChatBtn').addEventListener('click', () => closeCoachChat(true));
    getEl('coachCardPreview').addEventListener('click', () => openCoachChat({ focusInput: false }));

    getEl('askCoachBtn').addEventListener('click', () => {
      submitCoachQuestion(
        'Give me a practical review of my current MoneyWise balance, spending categories, monthly budget, alerts, and savings goal progress.',
        'Give me a full money review of my current finances.'
      );
    });

    getEl('coachQuestionForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = getEl('coachQuestionInput');
      if (input) submitCoachQuestion(input.value);
    });

    const questionInput = getEl('coachQuestionInput');
    let enterSendAt = 0;

    // Stop some browsers from adding a blank newline right after desktop Enter sends.
    questionInput.addEventListener('beforeinput', (event) => {
      if (event.inputType === 'insertLineBreak' && enterSendAt && Date.now() - enterSendAt < 300) {
        enterSendAt = 0;
        event.preventDefault();
      }
    });

    questionInput.addEventListener('input', () => {
      if (enterSendAt && Date.now() - enterSendAt < 300 && questionInput.value === '\n') {
        questionInput.value = '';
        enterSendAt = 0;
      }
      setFieldError('coachError', '');
      resizeCoachInput();
    });

    questionInput.addEventListener('keydown', (event) => {
      if (event.isComposing || event.key !== 'Enter' || event.shiftKey) {
        enterSendAt = 0;
        return;
      }
      // On touch phones, Return makes a new line; on desktop, Enter sends the prompt.
      if (isTouchPointer()) return;
      event.preventDefault();
      enterSendAt = Date.now();
      submitCoachQuestion(questionInput.value);
    });

    const newChatButton = getEl('clearCoachChatBtn');
    const historyLayer = getEl('coachHistoryLayer');
    const closeHistoryButton = getEl('closeCoachHistoryBtn');
    const clearNewChatPress = () => {
      if (!newChatPressTimer) return;
      clearTimeout(newChatPressTimer);
      newChatPressTimer = null;
    };

    newChatButton.addEventListener('pointerdown', (event) => {
      clearNewChatPress();
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      suppressNewChatClick = false;
      // A mouse already has right-click and Shift+F10 for history, so holding
      // the left button must not turn a slow click into a history open.
      // Only touch and pen use the hold timer.
      if (event.pointerType === 'mouse') return;
      newChatPressTimer = window.setTimeout(() => {
        newChatPressTimer = null;
        suppressNewChatClick = openCoachHistory();
      }, LONG_PRESS_MS);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => {
      newChatButton.addEventListener(type, clearNewChatPress);
    });
    // Desktop users can right-click the button instead of holding it.
    // Shift+F10 and the Menu key also fire this contextmenu event on a keyboard.
    newChatButton.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      clearNewChatPress();
      suppressNewChatClick = openCoachHistory();
    });
    newChatButton.addEventListener('click', () => {
      if (suppressNewChatClick) {
        suppressNewChatClick = false;
        if (isVisible('coachHistoryLayer')) closeHistoryButton.focus();
        return;
      }
      startNewCoachChat();
      renderCoachView();
      getEl('coachQuestionInput').focus();
    });

    closeHistoryButton.addEventListener('click', () => closeCoachHistory(true));
    // A real backdrop tap closes on pointerdown. A long-press release also
    // synthesizes a backdrop click; that one must only restore focus.
    historyLayer.addEventListener('pointerdown', (event) => {
      if (event.target === historyLayer) closeCoachHistory(true);
    });
    historyLayer.addEventListener('click', (event) => {
      if (event.target !== historyLayer || historyLayer.classList.contains('hidden')) return;
      closeHistoryButton.focus();
    });

    document.querySelectorAll('[data-coach-prompt]').forEach((chip) => {
      chip.addEventListener('click', () => submitCoachQuestion(chip.dataset.coachPrompt));
    });
  }

  function bindDialogAndKeyboardEvents() {
    getEl('confirmCancelBtn').addEventListener('click', () => closeConfirmDialog(true));
    getEl('confirmModalBackdrop').addEventListener('click', (event) => {
      if (event.target === getEl('confirmModalBackdrop')) closeConfirmDialog(true);
    });
    getEl('confirmOkBtn').addEventListener('click', () => {
      const callback = confirmCallback;
      closeConfirmDialog(true);
      if (typeof callback === 'function') callback();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (isVisible('tourOverlay')) {
          endTour();
          return;
        }
        if (isVisible('welcomeOverlay')) {
          dismissWelcome(false);
          return;
        }
        if (isVisible('confirmModalBackdrop')) {
          closeConfirmDialog(true);
          return;
        }
        if (isVisible('coachHistoryLayer')) {
          closeCoachHistory(true);
          return;
        }
        if (isVisible('coachChatOverlay')) {
          closeCoachChat(true);
          return;
        }
        closeEntryModal(true);
        closeAlertsPopover(true);
      } else if (event.key === 'Tab') {
        const overlay = getActiveOverlayContainer();
        if (overlay) trapFocusInContainer(event, overlay);
      }
    });
  }

  function bindOnboardingEvents() {
    getEl('welcomeStartTourBtn').addEventListener('click', () => dismissWelcome(true));
    getEl('welcomeExploreBtn').addEventListener('click', () => dismissWelcome(false));
    getEl('tourSkipBtn').addEventListener('click', endTour);
    getEl('tourBackBtn').addEventListener('click', () => stepTour(-1));
    getEl('tourNextBtn').addEventListener('click', () => stepTour(1));
    getEl('replayTourBtn').addEventListener('click', startTour);

    const repositionTour = () => {
      if (!isVisible('tourOverlay')) return;
      const step = TOUR_STEPS[tourStepIndex];
      scrollTourTargetIntoView(step);
      positionTour(step);
    };

    window.addEventListener('resize', repositionTour, { passive: true });
    window.addEventListener(
      'scroll',
      () => {
        if (isVisible('tourOverlay')) positionTour(TOUR_STEPS[tourStepIndex]);
      },
      { passive: true }
    );
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(state.theme);
    bindNavigationEvents();
    bindSettingsEvents();
    bindEntryModalEvents();
    bindHistoryFilterEvents();
    bindGoalAndCoachEvents();
    bindDialogAndKeyboardEvents();
    bindOnboardingEvents();

    const initialRoute = resolveRouteFromLocation(
      window.location.pathname,
      window.location.hash,
      window.history.state
    );
    setActiveView(initialRoute, { historyMode: 'replace' });
    if (!onboardingSeen) openWelcome();
  });
})();
