import { CATEGORY_IDS, categoryOf } from './categories';
import { round } from './currency';
import { allocate } from './finance';
import type { CategoryId, QuizAnswers } from './types';

export const DEFAULT_QUIZ: QuizAnswers = { top: [], eatingOut: 1, commute: 'public', subscriptions: 1, spare: 'save' };

const BASE: Record<CategoryId, number> = {
  transport: 10, food: 14, groceries: 14, bills: 16, shopping: 9, health: 5, entertainment: 8, subscriptions: 4, other: 10,
};

/** Turns quiz answers into category weights. Higher weight, bigger share of the budget. */
export function weightsFrom(quiz: QuizAnswers): Record<CategoryId, number> {
  const weights = { ...BASE };
  // First pick counts most.
  quiz.top.slice(0, 3).forEach((id, index) => (weights[id] += [16, 11, 7][index]!));
  weights.food += [-7, 0, 7, 14][quiz.eatingOut]!;
  weights.groceries += [4, 1, -2, -5][quiz.eatingOut]!;
  weights.transport += { walk: -7, public: -2, rides: 8, car: 11 }[quiz.commute];
  weights.subscriptions += [-3, 0, 3, 7][quiz.subscriptions]!;
  if (quiz.spare === 'play') weights.entertainment += 6;
  if (quiz.spare === 'shop') weights.shopping += 6;
  if (quiz.spare === 'social') {
    weights.food += 3;
    weights.entertainment += 3;
  }
  return weights;
}

export const limitsFrom = (budget: number, quiz: QuizAnswers): Record<CategoryId, number> => allocate(budget, weightsFrom(quiz));

const STYLES: Record<CategoryId, { name: string; line: string }> = {
  food: { name: 'The Foodie', line: 'Eating out is where your money has the most fun, so that is where a limit helps most.' },
  transport: { name: 'The Mover', line: 'Getting around costs you the most. Batching trips is your easiest win.' },
  shopping: { name: 'The Collector', line: 'You like nice things. Waiting a day before you buy keeps the ones you really want.' },
  entertainment: { name: 'The Player', line: 'Fun has a real place in your budget. Give it a number, then enjoy it without guilt.' },
  subscriptions: { name: 'The Streamer', line: 'Small monthly charges add up. A quick check every few months pays for itself.' },
  groceries: { name: 'The Home Cook', line: 'Most of your spending is essentials, which makes your months easy to predict.' },
  bills: { name: 'The Provider', line: 'Fixed costs lead your month. Knowing them early keeps the rest relaxed.' },
  health: { name: 'The Investor in You', line: 'You put your wellbeing first. Plan for it and it never comes as a surprise.' },
  other: { name: 'The All-Rounder', line: 'Your spending is spread evenly, so your total budget matters more than any one category.' },
};

export interface PlanInsights {
  style: { name: string; line: string };
  leading: CategoryId;
  /** Income left after budget, savings and emergency fund. Negative means over-committed. */
  unassigned: number;
  savingsShare: number;
  /** Three months of budget. */
  emergencyTarget: number;
  monthsToEmergency: number | null;
  perDay: number;
  tips: string[];
}

export function insightsFor(input: {
  income: number; budget: number; save: number; emergency: number; emergencySaved?: number;
  limits: Record<CategoryId, number>; quiz: QuizAnswers;
}): PlanInsights {
  const { income, budget, save, emergency, emergencySaved = 0, limits, quiz } = input;
  const leading = quiz.top[0] ?? CATEGORY_IDS.reduce((best, id) => (limits[id] > limits[best] ? id : best), 'other' as CategoryId);
  const unassigned = round(income - budget - save - emergency);
  const savingsShare = income > 0 ? (save + emergency) / income : 0;
  const emergencyTarget = round(budget * 3);
  const missing = Math.max(0, emergencyTarget - emergencySaved);
  const tips: string[] = [];
  if (unassigned < 0) tips.push('Your plan uses more than you earn. Lower the budget or one of the savings targets.');
  else if (savingsShare >= 0.2) tips.push(`You are keeping ${Math.round(savingsShare * 100)}% of your income. That is a strong start.`);
  else if (income > 0) tips.push(`You are keeping ${Math.round(savingsShare * 100)}% of your income. Try adding 1% each month.`);
  if (quiz.subscriptions >= 2) tips.push('Add your subscriptions in Bills to see what they cost you together.');
  tips.push(`Watch ${categoryOf(leading).label} first. It has the most room to move your month.`);
  if (quiz.spare !== 'save') tips.push('Move your savings the day you get paid, before the fun starts.');
  return {
    style: STYLES[leading],
    leading,
    unassigned,
    savingsShare,
    emergencyTarget,
    monthsToEmergency: emergency > 0 ? Math.ceil(missing / emergency) : null,
    perDay: round(budget / 30),
    tips: tips.slice(0, 3),
  };
}
