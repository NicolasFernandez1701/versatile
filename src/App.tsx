import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { authService } from '@/core/services';
import { useAuthStore } from './core/store/useAuthStore';
import { useThemeStore } from './core/store/useThemeStore';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { OnboardingPage } from './pages/onboarding/OnboardingPage';
import { TeacherOnboardingPage } from './pages/onboarding/TeacherOnboardingPage';
import { ProtectedRoute } from './ui/ProtectedRoute';
import { ToastContainer } from './ui/ToastContainer';
import { AdminLayout } from './pages/admin/layouts/AdminLayout';
import { AdminDashboard } from './pages/admin/dashboard/AdminDashboard';
import { ClassesPage } from './pages/admin/classes/ClassesPage';
import { PlansPage } from './pages/admin/plans/PlansPage';
import { FinancesPage } from './pages/admin/finances/FinancesPage';
import { StudentsPage } from './pages/admin/students/StudentsPage';
import { TeachersPage } from './pages/admin/teachers/TeachersPage';
import { EnrollmentsPage } from './pages/admin/enrollments/EnrollmentsPage';
import { AdminCalendarPage } from '@/pages/admin/calendar/AdminCalendarPage';

// Pages - Teacher
import { TeacherLayout } from '@/pages/teacher/layouts/TeacherLayout';
import { TeacherDashboard } from '@/pages/teacher/dashboard/TeacherDashboard';
import { TeacherClassesPage } from '@/pages/teacher/classes/TeacherClassesPage';

import { ProfilePage } from './pages/admin/profile/ProfilePage';
import { ReportsPage } from './pages/admin/reports/ReportsPage';
import { InvitationsPage } from './pages/admin/invitations/InvitationsPage';
import { StudentLayout } from './pages/student/layouts/StudentLayout';
import { StudentDashboard } from './pages/student/dashboard/StudentDashboard';
import { StudentClassesPage } from './pages/student/classes/StudentClassesPage';
import { StudentPlansPage } from './pages/student/plans/StudentPlansPage';

export default function App() {
  const { setUser, setLoading } = useAuthStore();
  const { theme } = useThemeStore();

  useEffect(() => {
    const root = window.document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      let activeTheme = theme;
      if (theme === 'system') {
        activeTheme = mediaQuery.matches ? 'dark' : 'light';
      }
      root.setAttribute('data-theme', activeTheme);
      root.style.colorScheme = activeTheme; // Keeps native inputs styled correctly
    };

    applyTheme();

    // Listen for system changes if 'system' is selected
    if (theme === 'system') {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
  }, [theme]);

  useEffect(() => {
    // Verificar sesión inicial
    authService
      .getCurrentUser()
      .then((user) => setUser(user))
      .catch(console.error)
      .finally(() => setLoading(false));

    // Suscribirse a cambios de sesión (login/logout/token refresh)
    const {
      data: { subscription }
    } = authService.onAuthStateChange((session) => {
      if (!session) {
        setUser(null);
        return;
      }

      // Never cast the raw session user to AppUser: it carries no memberships, so
      // setUser would leave current_studio_id null and break every studio-scoped
      // read and write. Re-fetch the full user instead.
      authService
        .getCurrentUser()
        .then((user) => setUser(user))
        .catch(console.error);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [setUser, setLoading]);

  return (
    <BrowserRouter>
      <div className="app-layout">
        <ToastContainer />
        <Routes>
          {/* Rutas Públicas */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Rutas de Onboarding (Protegidas pero para cualquier rol que le falte onboarding) */}
          <Route element={<ProtectedRoute />}>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/teacher-onboarding" element={<TeacherOnboardingPage />} />
          </Route>

          {/* Rutas Protegidas (Solo Admin) */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="classes" element={<ClassesPage />} />
              <Route path="plans" element={<PlansPage />} />
              <Route path="finances" element={<FinancesPage />} />
              <Route path="students" element={<StudentsPage />} />
              <Route path="teachers" element={<TeachersPage />} />
              <Route path="enrollments" element={<EnrollmentsPage />} />
              <Route path="calendar" element={<AdminCalendarPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="invitations" element={<InvitationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
          </Route>

          {/* Rutas Protegidas (Solo Profesor) */}
          <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
            <Route path="/teacher" element={<TeacherLayout />}>
              <Route path="dashboard" element={<TeacherDashboard />} />
              <Route path="classes" element={<TeacherClassesPage />} />
              <Route path="calendar" element={<AdminCalendarPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route index element={<Navigate to="dashboard" replace />} />
            </Route>
          </Route>

          {/* Rutas Protegidas (Solo Alumno) */}
          <Route element={<ProtectedRoute allowedRoles={['student']} />}>
            <Route path="/student" element={<StudentLayout />}>
              <Route path="dashboard" element={<StudentDashboard />} />
              <Route path="catalog" element={<AdminCalendarPage />} />
              <Route path="plans" element={<StudentPlansPage />} />
              <Route path="classes" element={<StudentClassesPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route index element={<Navigate to="dashboard" replace />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
