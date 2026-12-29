import { useTeacherDashboard } from '@/core/hooks/teacher/useTeacherDashboard';
import { Loader } from '@/ui';
import { Clock, Users } from 'lucide-react';
import '@/pages/admin/dashboard/dashboard.css'; // Reuse dashboard styles

const DAYS_MAP: Record<number, string> = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado'
};

export function TeacherDashboard() {
  const { classes, loading } = useTeacherDashboard();

  const today = new Date().getDay();
  const todayClasses = classes.filter((c) => c.day_of_week === today);
  const upcomingClasses = classes.filter((c) => c.day_of_week !== today);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="text-secondary">Resumen de tus clases y alumnos.</p>
        </div>
      </div>

      {loading ? (
        <div className="teacher-dashboard-loader">
          <Loader text="Cargando tu agenda..." />
        </div>
      ) : (
        <div className="teacher-dashboard-content">
          <div className="dashboard-section">
            <h2 className="section-title">Tus clases de hoy ({DAYS_MAP[today]})</h2>
            {todayClasses.length === 0 ? (
              <div className="empty-state teacher-empty-state">
                <p className="text-secondary">No tenés clases programadas para hoy.</p>
              </div>
            ) : (
              <div className="grid-responsive">
                {todayClasses.map((cls) => {
                  const enrollmentsCount = cls.enrollments?.[0]?.count || 0;
                  return (
                    <div key={cls.id} className="summary-card teacher-today-card">
                      <div className="teacher-today-card__header">
                        <h3 className="teacher-today-card__title">{cls.activity_name}</h3>
                        <span className="status-badge status-active">Hoy</span>
                      </div>

                      <div className="teacher-today-card__details">
                        <div className="teacher-card-meta-row">
                          <Clock size={16} />
                          <span>
                            {cls.start_time.substring(0, 5)} - {cls.end_time.substring(0, 5)}
                          </span>
                        </div>
                        <div className="teacher-card-meta-row">
                          <Users size={16} />
                          <span>
                            {enrollmentsCount}{' '}
                            {enrollmentsCount === 1 ? 'alumno inscripto' : 'alumnos inscriptos'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="dashboard-section">
            <h2 className="section-title">Otras clases en la semana</h2>
            {upcomingClasses.length === 0 ? (
              <div className="empty-state teacher-empty-state">
                <p className="text-secondary">No tenés otras clases asignadas en la semana.</p>
              </div>
            ) : (
              <div className="grid-responsive teacher-upcoming-grid">
                {upcomingClasses.map((cls) => {
                  const enrollmentsCount = cls.enrollments?.[0]?.count || 0;
                  return (
                    <div key={cls.id} className="teacher-upcoming-card">
                      <div className="teacher-upcoming-card__header">
                        <h4 className="teacher-upcoming-card__title">{cls.activity_name}</h4>
                        <span className="teacher-upcoming-card__day">
                          {DAYS_MAP[cls.day_of_week]}
                        </span>
                      </div>
                      <div className="teacher-upcoming-card__footer">
                        <span className="teacher-meta-inline">
                          <Clock size={14} /> {cls.start_time.substring(0, 5)}
                        </span>
                        <span className="teacher-meta-inline">
                          <Users size={14} /> {enrollmentsCount}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
