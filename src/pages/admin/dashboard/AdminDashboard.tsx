import { useNavigate } from 'react-router-dom';
import { Users, Calendar, TrendingUp, DollarSign, ClipboardList, BookOpen, Tag } from 'lucide-react';
import { SummaryCard } from './components/SummaryCard';
import { formatCurrency } from '@/core/utils/formatCurrency';
import { useAdminDashboard } from '@/core/hooks/admin/useAdminDashboard';
import { Loader } from '@/ui';
import './dashboard.css';

export function AdminDashboard() {
  const navigate = useNavigate();
  const resource = useAdminDashboard();

  const stats = resource.data?.stats ?? null;
  const balance = resource.data?.balance ?? null;
  const todayClasses = resource.data?.todayClasses ?? [];
  const loading = resource.loading;

  if (loading || !stats || !balance) {
    return (
      <div className="page-container dashboard-loader-page">
        <Loader text="Cargando métricas..." />
      </div>
    );
  }

  return (
    <div className="page-container dashboard-page">
      <div className="dashboard-section">
        <h2 className="section-title">Vista general</h2>
        <div className="summary-grid">
          <SummaryCard
            title="Ingresos del Mes"
            value={formatCurrency(balance.monthlyTotal)}
            icon={DollarSign}
            iconColorClass="text-success"
            onClick={() => navigate('/admin/finances')}
          />
          <SummaryCard
            title="Ingresos del Año"
            value={formatCurrency(balance.annualTotal)}
            icon={TrendingUp}
            iconColorClass="text-primary"
            onClick={() => navigate('/admin/finances')}
          />
          <SummaryCard
            title="Alumnos Activos"
            value={stats.totalStudents}
            icon={Users}
            iconColorClass="text-primary"
            onClick={() => navigate('/admin/students')}
          />
          <SummaryCard
            title="Clases Activas"
            value={stats.activeClasses}
            icon={Calendar}
            iconColorClass="text-secondary"
            onClick={() => navigate('/admin/classes')}
          />
        </div>
      </div>

      <div className="dashboard-section hide-on-desktop">
        <h2 className="section-title">Acciones rápidas</h2>
        <div className="action-grid">
          {/* Fila 1: Gestión de Personas y Clases */}
          <button className="quick-action-btn" onClick={() => navigate('/admin/students')}>
            <div className="action-icon-wrapper bg-students">
              <Users size={24} />
            </div>
            <span>Alumnos</span>
          </button>

          <button className="quick-action-btn" onClick={() => navigate('/admin/teachers')}>
            <div className="action-icon-wrapper bg-teachers">
              <BookOpen size={24} />
            </div>
            <span>Profesores</span>
          </button>

          <button className="quick-action-btn" onClick={() => navigate('/admin/calendar')}>
            <div className="action-icon-wrapper bg-calendar">
              <Calendar size={24} />
            </div>
            <span>Grilla</span>
          </button>

          {/* Fila 2: Gestión de Negocio y Finanzas */}
          <button className="quick-action-btn" onClick={() => navigate('/admin/plans')}>
            <div className="action-icon-wrapper bg-plans">
              <Tag size={24} />
            </div>
            <span>Planes</span>
          </button>

          <button className="quick-action-btn" onClick={() => navigate('/admin/enrollments')}>
            <div className="action-icon-wrapper bg-enrollments">
              <ClipboardList size={24} />
            </div>
            <span>Matrículas</span>
          </button>

          <button className="quick-action-btn" onClick={() => navigate('/admin/finances')}>
            <div className="action-icon-wrapper bg-payments">
              <DollarSign size={24} />
            </div>
            <span>Finanzas</span>
          </button>
        </div>
      </div>

      <div className="dashboard-section">
        <div className="dashboard-section-header">
          <h2 className="section-title section-title--flush">Clases de hoy</h2>
        </div>

        <div className="today-classes-list">
          {todayClasses.length === 0 ? (
            <div className="empty-state-cell today-empty-cell">
              No hay clases programadas para hoy.
            </div>
          ) : (
            todayClasses.map((cls) => (
              <div key={cls.id} className="today-class-card">
                <div className="class-info">
                  <span className="class-name">{cls.activity_name}</span>
                  <span className="class-prof">
                    Prof: {cls.profiles?.full_name || 'Sin Asignar'}
                  </span>
                </div>
                <div className="class-time-badge">
                  <span>
                    {cls.start_time.substring(0, 5)} - {cls.end_time.substring(0, 5)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
