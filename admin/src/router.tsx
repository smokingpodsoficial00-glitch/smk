import { createBrowserRouter, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { AtivarContaPage } from './pages/AtivarContaPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { OnboardingPage } from './pages/OnboardingPage';

import { DashboardLayout } from './layouts/DashboardLayout';

// Lazy-loaded dashboard modules — cada um carrega sob demanda (~80% redução no bundle inicial)
const KanbanBoard = lazy(() => import('./components/KanbanBoard'));
const FinanceDashboard = lazy(() => import('./components/FinanceDashboard'));
const SupplyChainDashboard = lazy(() => import('./components/SupplyChainDashboard'));
const CRMDashboard = lazy(() => import('./components/CRMDashboard'));
const WholesaleDashboard = lazy(() => import('./components/WholesaleDashboard'));
const MarketingModule = lazy(() => import('./components/MarketingModule'));
const PartnersDashboard = lazy(() => import('./components/PartnersDashboard'));
const SettingsPage = lazy(() => import('./components/SettingsPage'));
const SaasManagementDashboard = lazy(() => import('./components/SaasManagementDashboard'));
const LandingPage = lazy(() => import('./pages/LandingPage').then(m => ({ default: m.LandingPage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
import { MasterAdminGuard } from './components/auth/MasterAdminGuard';
import { ProFeatureRouteGuard } from './components/auth/PlanUpgradeGate';

import { AdminLayout } from './layouts/AdminLayout';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminCompanies } from './pages/admin/AdminCompanies';
import { AdminPlans } from './pages/admin/AdminPlans';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminLogs } from './pages/admin/AdminLogs';
import { AdminFinance } from './pages/admin/AdminFinance';

import { useAuth } from './contexts/AuthContext';

function LazyFallback() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center h-full bg-[#050505] text-white/60 gap-3">
      <div className="size-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-semibold tracking-wide text-white/40 uppercase">Carregando módulo...</span>
    </div>
  );
}

function SuspenseWrap({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<LazyFallback />}>{children}</Suspense>;
}

// Rota raiz inteligente:
// - No domínio do sistema da loja (smoking-pods-admin ou localhost): NUNCA exibe LP na raiz. Vai direto ao painel (/pedidos) ou login.
// - No domínio comercial (smk-system): exibe a Landing Page oficial de vendas.
function RootRoute() {
  const isMarketingDomain = typeof window !== 'undefined' && (
    window.location.hostname.includes('smk-system') || 
    window.location.hostname.includes('smksystem')
  );

  if (!isMarketingDomain) {
    return <Navigate to="/pedidos" replace />;
  }

  return <SuspenseWrap><LandingPage /></SuspenseWrap>;
}

export const router = createBrowserRouter([
  // Root Domain Route
  {
    path: '/',
    element: <RootRoute />,
  },

  // Public Auth Routes
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/ativar-conta',
    element: <AtivarContaPage />,
  },
  {
    path: '/cadastro',
    element: <Navigate to="/checkout" replace />,
  },
  {
    path: '/esqueci-senha',
    element: <ForgotPasswordPage />,
  },
  {
    path: '/lp',
    element: <SuspenseWrap><LandingPage /></SuspenseWrap>,
  },
  {
    path: '/planos',
    element: <SuspenseWrap><LandingPage /></SuspenseWrap>,
  },
  {
    path: '/checkout',
    element: <SuspenseWrap><CheckoutPage /></SuspenseWrap>,
  },

  // Onboarding Wizard Route
  {
    path: '/onboarding',
    element: (
      <ProtectedRoute>
        <OnboardingPage />
      </ProtectedRoute>
    ),
  },

  // Tenant Main App Routes (Wrapped in ProtectedRoute and DashboardLayout)
  {
    element: (
      <ProtectedRoute>
        <DashboardLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: 'pedidos',
        element: <SuspenseWrap><KanbanBoard /></SuspenseWrap>,
      },
      {
        path: 'financeiro',
        element: <SuspenseWrap><FinanceDashboard /></SuspenseWrap>,
      },
      {
        path: 'estoque',
        element: <SuspenseWrap><SupplyChainDashboard /></SuspenseWrap>,
      },
      {
        path: 'clientes',
        element: (
          <ProFeatureRouteGuard feature="crm">
            <SuspenseWrap><CRMDashboard /></SuspenseWrap>
          </ProFeatureRouteGuard>
        ),
      },
      {
        path: 'atacado',
        element: (
          <MasterAdminGuard>
            <SuspenseWrap><WholesaleDashboard /></SuspenseWrap>
          </MasterAdminGuard>
        ),
      },
      {
        path: 'marketing',
        element: (
          <ProFeatureRouteGuard feature="marketing">
            <SuspenseWrap><MarketingModule /></SuspenseWrap>
          </ProFeatureRouteGuard>
        ),
      },
      {
        path: 'socios',
        element: (
          <ProFeatureRouteGuard feature="socios">
            <SuspenseWrap><FinanceDashboard initialTab="socios" /></SuspenseWrap>
          </ProFeatureRouteGuard>
        ),
      },
      {
        path: 'tarefas',
        element: <Navigate to="/pedidos" replace />,
      },
      {
        path: 'configuracoes',
        element: <SuspenseWrap><SettingsPage /></SuspenseWrap>,
      },
      {
        path: 'gestao-saas',
        element: (
          <MasterAdminGuard>
            <SuspenseWrap><SaasManagementDashboard /></SuspenseWrap>
          </MasterAdminGuard>
        ),
      },
    ],
  },

  // SaaS Super Admin Internal Panel Routes
  {
    path: '/admin',
    element: (
      <ProtectedRoute requireSuperAdmin>
        <AdminLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'dashboard',
        element: <AdminDashboard />,
      },
      {
        path: 'empresas',
        element: <AdminCompanies />,
      },
      {
        path: 'planos',
        element: <AdminPlans />,
      },
      {
        path: 'usuarios',
        element: <AdminUsers />,
      },
      {
        path: 'logs',
        element: <AdminLogs />,
      },
      {
        path: 'financeiro',
        element: <AdminFinance />,
      },
    ],
  },

  // Fallback Wildcard Route
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
