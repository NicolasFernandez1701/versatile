import { Loader, Button } from '@/ui';
import { CalendarDays, Users, CheckCircle, XCircle, Clock, UserCheck } from 'lucide-react';
import { useTeacherClasses } from '@/core/hooks/teacher/useTeacherClasses';
import { useClassAttendance } from '@/core/hooks/teacher/useClassAttendance';
import type { AttendanceRecord } from '@/core/types/attendance.types';
import '@/pages/admin/dashboard/dashboard.css';
import './teacher-classes.css';

const DAYS_MAP: Record<number, string> = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
};

export function TeacherClassesPage() {
  const { classes, loading, selectedClass, setSelectedClass, activeTab, setActiveTab, todayStr } =
    useTeacherClasses();
  const { enrollments, attendances, loadingDetails, handleToggleAttendance } = useClassAttendance({
    selectedClass,
    activeTab,
    todayStr,
  });

  const onToggleAttendance = (record: AttendanceRecord, newStatus: 'present' | 'absent') => {
    handleToggleAttendance(record, newStatus);
  };

  const activeEnrollments = enrollments.filter((en) => en.attendance_status !== 'cancelled');
  const cancelledEnrollments = enrollments.filter((en) => en.attendance_status === 'cancelled');

  if (loading) {
    return (
      <div className="teacher-classes-loader">
        <Loader />
      </div>
    );
  }

  return (
    <div className="page-container teacher-classes-page">
      <div className="page-header teacher-classes-header">
        <div>
          <h1>Mis Clases</h1>
          <p className="text-secondary">Gestión de inscriptos y asistencia diaria.</p>
        </div>
      </div>

      <div className="teacher-classes-layout">
        {/* Left Sidebar: Class List */}
        <div className="teacher-classes-sidebar">
          {classes.map((cls) => (
            <div
              key={cls.id}
              onClick={() => setSelectedClass(cls)}
              className={`teacher-class-card ${
                selectedClass?.id === cls.id ? 'teacher-class-card--selected' : ''
              }`}
            >
              <h4 className="teacher-class-card__title">{cls.activity_name}</h4>
              <div className="teacher-class-card__meta">
                <span className="teacher-inline-meta">
                  <CalendarDays size={14} /> {DAYS_MAP[cls.day_of_week]}
                </span>
                <span className="teacher-inline-meta">
                  <Clock size={14} /> {cls.start_time.substring(0, 5)}
                </span>
              </div>
            </div>
          ))}
          {classes.length === 0 && (
            <p className="text-secondary text-center">No tenés clases asignadas.</p>
          )}
        </div>

        {/* Right Content: Class Details */}
        {selectedClass && (
          <div className="teacher-class-detail">
            <div className="teacher-class-detail__header">
              <div>
                <h2>{selectedClass.activity_name}</h2>
                <p className="text-secondary">
                  {DAYS_MAP[selectedClass.day_of_week]} de{' '}
                  {selectedClass.start_time.substring(0, 5)} a{' '}
                  {selectedClass.end_time.substring(0, 5)}
                </p>
              </div>
              <div className="teacher-tabs">
                <button
                  onClick={() => setActiveTab('asistencia')}
                  className={`teacher-tab ${activeTab === 'asistencia' ? 'teacher-tab--active' : ''}`}
                >
                  Asistencia de Hoy
                </button>
                <button
                  onClick={() => setActiveTab('padron')}
                  className={`teacher-tab ${activeTab === 'padron' ? 'teacher-tab--active' : ''}`}
                >
                  Padrón Completo
                </button>
              </div>
            </div>

            <div className="teacher-class-detail__body">
              {loadingDetails ? (
                <div className="teacher-classes-loader">
                  <Loader />
                </div>
              ) : activeTab === 'padron' ? (
                // Padrón View: active enrollees vs logical cancellations (bajas)
                <div className="teacher-padron">
                  <div>
                    <h3 className="teacher-section-heading">
                      <Users size={20} /> Inscriptos ({activeEnrollments.length})
                    </h3>
                    {activeEnrollments.length === 0 ? (
                      <p className="text-secondary text-center teacher-empty-note">
                        No hay alumnos inscriptos en esta clase.
                      </p>
                    ) : (
                      <div className="teacher-card-list">
                        {activeEnrollments.map((en) => (
                          <div key={en.id} className="teacher-person-card">
                            <div>
                              <p className="teacher-person-name">{en.profiles?.full_name}</p>
                              <p className="text-secondary teacher-person-meta">
                                {en.profiles?.phone || 'Sin teléfono'} • {en.profiles?.email}
                              </p>
                              <p className="text-secondary teacher-person-meta">
                                Reserva: {en.reservation_date}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="teacher-section-heading">
                      <XCircle size={20} /> Bajas ({cancelledEnrollments.length})
                    </h3>
                    {cancelledEnrollments.length === 0 ? (
                      <p className="text-secondary text-center teacher-empty-note">
                        No hay bajas registradas en esta clase.
                      </p>
                    ) : (
                      <div className="teacher-card-list">
                        {cancelledEnrollments.map((en) => (
                          <div key={en.id} className="teacher-person-card">
                            <div>
                              <p className="teacher-person-name">{en.profiles?.full_name}</p>
                              <p className="text-secondary teacher-person-meta">
                                Reserva: {en.reservation_date} • Baja:{' '}
                                {en.cancelled_at
                                  ? new Date(en.cancelled_at).toLocaleDateString('es-AR')
                                  : 'Sin fecha'}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // Asistencia View
                <div>
                  <h3 className="teacher-section-heading">
                    <UserCheck size={20} /> Alumnos Confirmados ({attendances.length})
                  </h3>
                  <p className="text-secondary teacher-attendance-hint">
                    Esta lista muestra solo a los alumnos que confirmaron su reserva para la clase
                    de hoy ({todayStr}).
                  </p>

                  {attendances.length === 0 ? (
                    <div className="teacher-attendance-empty">
                      <p className="text-secondary">Ningún alumno reservó su lugar para hoy.</p>
                    </div>
                  ) : (
                    <div className="teacher-card-list">
                      {attendances.map((att) => (
                        <div key={att.id} className="teacher-person-card">
                          <div>
                            <p className="teacher-person-name">
                              {att.enrollments?.profiles?.full_name}
                            </p>
                            <p className="text-secondary teacher-person-meta">
                              Estado reserva:{' '}
                              {att.status === 'confirmed'
                                ? 'Confirmado'
                                : att.status === 'present'
                                  ? 'Presente'
                                  : 'Ausente'}
                            </p>
                          </div>
                          <div className="teacher-attendance-actions">
                            <Button
                              variant={att.status === 'present' ? 'primary' : 'secondary'}
                              onClick={() => onToggleAttendance(att, 'present')}
                              className="teacher-attendance-btn"
                            >
                              <CheckCircle size={18} className="teacher-attendance-btn__icon" />{' '}
                              Presente
                            </Button>
                            <Button
                              variant={att.status === 'absent' ? 'primary' : 'secondary'}
                              onClick={() => onToggleAttendance(att, 'absent')}
                              className={`teacher-attendance-btn teacher-attendance-btn--absent ${
                                att.status === 'absent'
                                  ? 'teacher-attendance-btn--absent-active'
                                  : ''
                              }`}
                            >
                              <XCircle size={18} className="teacher-attendance-btn__icon" /> Ausente
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
