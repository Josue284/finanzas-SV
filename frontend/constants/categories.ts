export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export const CATEGORIES: Category[] = [
  { id: 'food', name: 'Food & Dining', emoji: '🍔', color: '#FF6B6B' },
  { id: 'transport', name: 'Transportation', emoji: '🚗', color: '#4ECDC4' },
  { id: 'housing', name: 'Housing', emoji: '🏠', color: '#45B7D1' },
  { id: 'entertainment', name: 'Entertainment', emoji: '🎮', color: '#96CEB4' },
  { id: 'health', name: 'Healthcare', emoji: '💊', color: '#FF8E53' },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️', color: '#C7B3FF' },
  { id: 'education', name: 'Education', emoji: '📚', color: '#FFD93D' },
  { id: 'travel', name: 'Travel', emoji: '✈️', color: '#6BCB77' },
  { id: 'utilities', name: 'Utilities', emoji: '⚡', color: '#FFB347' },
  { id: 'subscriptions', name: 'Subscriptions', emoji: '🔄', color: '#87CEEB' },
  { id: 'savings', name: 'Savings', emoji: '💰', color: '#98FB98' },
  { id: 'other', name: 'Other', emoji: '📦', color: '#B0BEC5' },
];

export const getCategoryById = (id: string): Category =>
  CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const GOAL_COLORS = ['#4338CA', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0891B2'];
