# FinWise - PRD (Product Requirements Document)

## Overview
FinWise es una aplicación móvil completa de gestión financiera personal y familiar con enfoque en control de presupuesto, análisis inteligente de gastos y mejora de hábitos financieros.

## Architecture
- **Frontend**: React Native + Expo SDK 54 (Expo Router file-based navigation)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB (finwise_db)
- **AI**: OpenAI GPT-4o via Emergent Universal Key (emergentintegrations library)
- **Auth**: JWT Bearer tokens (30-day expiry)

## User Personas
- Profesionales 25-45 años con ingresos medios-altos
- Familias que quieren controlar gastos compartidos
- Personas que buscan cumplir metas de ahorro (emergencia, viaje, auto)

## Core Requirements (Static)
1. Autenticación segura con JWT Bearer tokens
2. Onboarding inteligente (ingresos, gastos fijos, objetivos)
3. Sistema de presupuesto por categorías con límites mensuales
4. Registro de gastos con clasificación IA (GPT-4o)
5. Metas financieras con progreso visual
6. Reportes mensuales con gráficas
7. Recomendaciones IA personalizadas
8. Modo claro/oscuro adaptable
9. Moneda USD

## What's Been Implemented (MVP - April 2026)

### Backend (FastAPI)
- POST /api/auth/register - Registro con email/password
- POST /api/auth/login - Login con JWT Bearer token
- GET /api/auth/me - Obtener usuario actual
- POST /api/user/onboarding - Setup inicial con auto-generación de presupuesto
- GET/PUT /api/user/profile - Perfil de usuario
- GET/POST/PUT/DELETE /api/budget/categories - CRUD categorías de presupuesto
- GET/POST/PUT/DELETE /api/expenses - CRUD gastos
- GET/POST/PUT/DELETE /api/goals - CRUD metas financieras
- POST /api/goals/{id}/contribute - Contribuir a meta
- GET /api/reports/overview - Dashboard overview
- GET /api/reports/monthly - Reporte mensual con breakdown por categoría
- POST /api/ai/categorize - Clasificación IA de gasto (GPT-4o)
- GET /api/ai/recommendations - Recomendaciones IA personalizadas

### Frontend (Expo Router)
- app/(auth)/login.tsx - Pantalla login
- app/(auth)/register.tsx - Pantalla registro
- app/onboarding.tsx - Wizard 3 pasos (ingresos, gastos fijos, objetivo)
- app/(tabs)/index.tsx - Dashboard con métricas clave
- app/(tabs)/expenses.tsx - Lista de gastos con filtros
- app/(tabs)/budget.tsx - Presupuesto por categorías
- app/(tabs)/goals.tsx - Metas financieras con progreso visual
- app/(tabs)/reports.tsx - Reportes mensuales con gráficas personalizadas
- app/settings.tsx - Configuración y perfil
- components/AddExpenseModal.tsx - Modal IA para agregar gasto

### Database Schema (MongoDB)
- users: email, name, password_hash, monthly_income, fixed_expenses, financial_goal, onboarding_done
- budget_categories: user_id, category_id, name, emoji, color, limit, month, year
- expenses: user_id, name, amount, category_id, date, note, is_ai_categorized
- goals: user_id, name, target_amount, current_amount, target_date, priority, note

## Prioritized Backlog

### P0 - Critical (Next Sprint)
- Sistema compartido familia/pareja (grupos + invitación QR/código)
- Notificaciones inteligentes (alertas de presupuesto)

### P1 - High Priority
- Escaneo de recibos (OCR con GPT Vision)
- Calendario financiero (visualizar pagos futuros)
- Simulación financiera (cambios en ingresos/gastos)
- Exportar reportes (PDF/CSV)

### P2 - Nice to Have
- Sistema de hábitos financieros (streaks)
- Detección automática de suscripciones
- Multi-moneda
- Integración con cuentas bancarias

## Test Credentials
- Admin: admin@finwise.com / Admin123! (con datos de ejemplo)

## Next Tasks
1. Implementar grupos familiares (P0)
2. Agregar notificaciones push (P0)  
3. Agregar OCR de recibos con imagen (P1)
4. Calendar view de pagos recurrentes (P1)
