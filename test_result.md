#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

user_problem_statement: |
  FinWise: app móvil de gestión financiera personal y familiar (Expo + FastAPI + MongoDB).
  Funcionalidades: presupuesto, IA para gastos, metas, calendario, notificaciones push, OCR.
  UI moderna, minimalista, responsive y 100% en español.

backend:
  - task: "Recomendaciones IA en español + category_id en alertas"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
      - working: true
        agent: "main"
        comment: "Prompt de GPT-4o ahora pide respuestas en español. Fallback i18n. budget_alerts incluye category_id para que el frontend pueda mapear nombres."

frontend:
  - task: "i18n español + responsive en TODAS las pantallas"
    implemented: true
    working: true
    file: "/app/frontend/app/**, /app/frontend/components/AddExpenseModal.tsx, /app/frontend/utils/{api,responsive}.ts, /app/frontend/constants/categories.ts"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
      - working: true
        agent: "main"
        comment: |
          Aplicado i18n+responsive a: login, register, onboarding, dashboard, expenses, budget, goals, reports, settings, AddExpenseModal, tabs/_layout.
          - Categorías ahora están en español (Alimentación, Transporte, etc.) y se resuelven desde el catálogo local al renderizar.
          - formatCurrency/formatDate/getMonthName ahora usan locale es-MX.
          - Responsive: spacing, fontSize, maxContentWidth (600 en tablet), touchTarget para accesibilidad.
          - Cap del scale a 1.25x para evitar fuentes gigantes en tablet.
          - Verificado por screenshot en 390x844 (phone) y 768x1024 (tablet) — todo en español, layout adaptativo.

  - task: "Fix UX: keyboard handling + overlay sutil + selector chips"
    implemented: true
    working: true
    file: "/app/frontend/components/AddExpenseModal.tsx, /app/frontend/app/(tabs)/budget.tsx, /app/frontend/app/(tabs)/goals.tsx, /app/frontend/constants/theme.ts"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
      - working: true
        agent: "main"
        comment: |
          Refactor de los 3 bottom-sheets (Agregar Gasto, Presupuesto, Metas):
          - Patrón robusto: KeyboardAvoidingView envuelve TODO con flex:1 + justifyContent:'flex-end'.
            Sheet relative (no absolute) → KAV puede empujar correctamente cuando aparece teclado.
          - ScrollView con keyboardShouldPersistTaps='handled' + keyboardDismissMode='on-drag' + automaticallyAdjustKeyboardInsets (iOS).
          - Backdrop como Pressable con StyleSheet.absoluteFillObject (cierre al tocar fuera).
          - statusBarTranslucent activado para mejor manejo en Android.
          - returnKeyType correcto en cada input (next/done).
          - Selector de categorías cambiado de grid 4-col a CHIPS HORIZONTALES con scroll lateral — no rompe el flujo vertical, no requiere overlay adicional.
          - Overlay del backdrop reducido de rgba(0,0,0,0.5) → rgba(15,23,42,0.18) light y rgba(0,0,0,0.7) → rgba(0,0,0,0.4) implícito en bg2 dark, conservando contexto visible.
          - Verificado por screenshots: usuario ve el dashboard detrás del sheet, los 12 categorías se deslizan suavemente, todo el formulario es alcanzable sin que el teclado lo cubra.

metadata:
  created_by: "main_agent"
  version: "1.1"
  test_sequence: 0
  run_ui: false

test_plan:
  current_focus:
    - "i18n español + responsive en TODAS las pantallas"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
  - agent: "main"
    message: |
      i18n español + responsive aplicado en toda la app. Listo para validación del usuario.
      Próximo: implementar P0 notificaciones push de presupuesto, P1 calendario y P1 OCR de recibos.
