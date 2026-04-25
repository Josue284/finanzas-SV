export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export const CATEGORIES: Category[] = [
  { id: 'food', name: 'Alimentación', emoji: '🍔', color: '#FF6B6B' },
  { id: 'transport', name: 'Transporte', emoji: '🚗', color: '#4ECDC4' },
  { id: 'housing', name: 'Vivienda', emoji: '🏠', color: '#45B7D1' },
  { id: 'entertainment', name: 'Entretenimiento', emoji: '🎮', color: '#96CEB4' },
  { id: 'health', name: 'Salud', emoji: '💊', color: '#FF8E53' },
  { id: 'shopping', name: 'Compras', emoji: '🛍️', color: '#C7B3FF' },
  { id: 'education', name: 'Educación', emoji: '📚', color: '#FFD93D' },
  { id: 'travel', name: 'Viajes', emoji: '✈️', color: '#6BCB77' },
  { id: 'utilities', name: 'Servicios', emoji: '⚡', color: '#FFB347' },
  { id: 'subscriptions', name: 'Suscripciones', emoji: '🔄', color: '#87CEEB' },
  { id: 'savings', name: 'Ahorros', emoji: '💰', color: '#98FB98' },
  { id: 'other', name: 'Otros', emoji: '📦', color: '#B0BEC5' },
];

export const getCategoryById = (id: string): Category =>
  CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const GOAL_COLORS = ['#4338CA', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0891B2'];
