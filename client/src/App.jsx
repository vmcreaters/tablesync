import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ThemeProvider } from './context/ThemeContext';
import { ROLE_META } from './lib/constants';
import LoginPage from './pages/LoginPage';
import OwnerLoginPage from './pages/OwnerLoginPage';
import WaiterDashboard from './pages/WaiterDashboard';
import KitchenDashboard from './pages/KitchenDashboard';
import ManagerDashboard from './pages/ManagerDashboard';
import AdminDashboard from './pages/AdminDashboard';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream-100 text-ink-500 text-sm font-medium">
        Connecting to TableSync...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_META[user.role]?.home || '/waiter'} replace />;
  }
  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_META[user.role]?.home || '/waiter'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RealtimeProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/owner-login" element={<OwnerLoginPage />} />
            <Route path="/" element={<HomeRedirect />} />
            <Route
              path="/waiter/*"
              element={
                <ProtectedRoute allowedRoles={['waiter', 'manager', 'admin']}>
                  <WaiterDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/kitchen/*"
              element={
                <ProtectedRoute allowedRoles={['kitchen', 'manager', 'admin']}>
                  <KitchenDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/manager/*"
              element={
                <ProtectedRoute allowedRoles={['manager', 'admin']}>
                  <ManagerDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </RealtimeProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
