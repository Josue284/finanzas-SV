// i18n/index.ts - Sistema de internacionalización
// Para agregar un nuevo idioma: importar el archivo y cambiar el locale

import es from './es';

// Locale actual - en el futuro se puede obtener del sistema o del usuario
const currentLocale = 'es';

const locales: Record<string, typeof es> = { es };

export function useTranslation() {
  const strings = locales[currentLocale] || es;
  return { t: strings, locale: currentLocale };
}

// Helper para formatear moneda en español
export function formatMoneda(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(amount);
}

// Helper para formatear fecha en español
export function formatFecha(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

// Helper para obtener nombre del mes en español
export function getNombreMes(month: number): string {
  const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  return meses[month - 1] || '';
}

// Helper para saludo según hora
export function getSaludo(nombre: string): string {
  const hora = new Date().getHours();
  if (hora < 12) return `Buenos días, ${nombre} 👋`;
  if (hora < 17) return `Buenas tardes, ${nombre} 👋`;
  return `Buenas noches, ${nombre} 👋`;
}
