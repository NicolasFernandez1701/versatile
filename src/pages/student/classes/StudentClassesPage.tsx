import { useState, useMemo } from 'react';
import { useAuthStore } from '@/core/store/useAuthStore';
import { Loader, Button, ConfirmModal } from '@/ui';
import { Clock, CheckCircle, XCircle } from 'lucide-react';
import { useStudentClassesData } from '@/core/hooks/student/useStudentClassesData';
import {
  useEnrollClass,
  useCancelClass,
  isActivityAvailable,
  buildClassDateTime,
  isCancelWindowOpen,
  CANCEL_CUTOFF_HINT,
} from '@/core/hooks/student/useStudentClassesBooking';
import { formatCurrency } from '@/core/utils/formatCurrency';
import type { ClassEntity } from '@/core/types/classes.types';
import './StudentClassesPage.css';

const DAYS_MAP: Record<number, string> = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
};

// Keep the drop-in price compact on mobile (Intl inserts a space after $).
function formatDropinPrice(value: number): string {
  return formatCurrency(value).replace(/\s/g, '');
}

export function StudentClassesPage() {
  const { user } = useAuthStore();

  // Computed once on mount. The stable identity keeps the content-derived fetch
  // key stable across re-renders, and the dates are available on the first
  // render instead of one commit later.
  const [weekDates] = useState<Record<number, Date>>(() => {
    const today = new Date();
    // The day arithmetic runs against a fixed Monday anchor: setDate() mutates
    // its receiver, so chaining it across iterations drifts into earlier months
    // whenever the current week starts in the previous one.
    const monday = new Date(today);
    monday.setDate(today.getDate() - today.getDay() + 1);
    const dates: Record<number, Date> = {};

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      dates[d.getDay()] = d;
    }

    return dates;
  });

  const { loading, classesList, reservations, planLimits, loadData } = useStudentClassesData(weekDates);
  const hasActivePlan =
    planLimits.limit > 0 || Object.keys(planLimits.perActivity).length > 0;
  const { enroll } = useEnrollClass({ studentId: user?.id, refresh: loadData, hasActivePlan });
  const { cancel } = useCancelClass({ refresh: loadData });
  const [reservationToCancel, setReservationToCancel] = useState<{
    id: string;
    activityName: string;
    dayName: string;
  } | null>(null);

  const confirmCancel = async () => {
    if (!reservationToCancel) return;
    const target = reservationToCancel;
    await cancel(target.id);
    setReservationToCancel(null);
  };

  const classesByDay = useMemo<Record<number, ClassEntity[]>>(() => {
    const grouped: Record<number, ClassEntity[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
      0: [],
    };

    classesList.forEach((cls) => {
      if (grouped[cls.day_of_week]) {
        grouped[cls.day_of_week].push(cls);
      }
    });

    return grouped;
  }, [classesList]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
        <Loader />
      </div>
    );
  }

  const totalConsumed = Object.values(planLimits.perActivity).reduce((sum, q) => sum + q.consumed, 0);

  return (
    <div
      className="page-container"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1.5rem' }}
    >
      <div className="page-header" style={{ marginBottom: 0, flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1>Reservar Clases</h1>
          <p className="text-secondary">Explorá la grilla semanal y reservá tus lugares.</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {Object.keys(planLimits.perActivity).length > 0 ? (
            Object.values(planLimits.perActivity).map((quota) => (
              <span
                key={quota.activity_name}
                style={{
                  background: quota.remaining > 0 ? 'var(--primary-color)' : 'var(--error-color)',
                  color: 'white',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '20px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                {quota.activity_name} {quota.consumed}/{quota.total}
              </span>
            ))
          ) : (
            <span
              style={{
                background: 'var(--primary-color)',
                color: 'white',
                padding: '0.35rem 0.75rem',
                borderRadius: '20px',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
            >
              Créditos: {totalConsumed}/{planLimits.limit}
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          gap: '2rem',
          flex: 1,
          alignItems: 'flex-start',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            flex: 1,
            background: 'var(--surface-color)',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '2rem',
          }}
        >
          {[1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => {
            const dayClasses = classesByDay[dayOfWeek];
            if (!dayClasses || dayClasses.length === 0) return null;

            const classDate = weekDates[dayOfWeek];
            const dateStr = classDate?.toISOString().split('T')[0];

            return (
              <div key={dayOfWeek} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <h2
                  style={{
                    fontSize: '1.2rem',
                    color: 'var(--primary-color)',
                    borderBottom: '2px solid var(--border-color)',
                    paddingBottom: '0.5rem',
                  }}
                >
                  {DAYS_MAP[dayOfWeek]} - {dateStr}
                </h2>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {dayClasses.map((cls) => {
                    const reservation = reservations.find(
                      (r) =>
                        r.enrollments?.class_id === cls.id &&
                        r.date === dateStr &&
                        r.status !== 'cancelled'
                    );

                    const now = new Date();
                    const classDateTime = new Date(classDate);
                    const [hours, minutes] = cls.start_time.split(':');
                    classDateTime.setHours(parseInt(hours, 10), parseInt(minutes, 10), 0, 0);
                    const isPast = now > classDateTime;
                    const canCancel = reservation
                      ? isCancelWindowOpen(buildClassDateTime(reservation.date, cls.start_time), now)
                      : false;

                    return (
                      <div
                        key={cls.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '1.25rem',
                          background: 'var(--background-color)',
                          borderRadius: '12px',
                          border: '1px solid var(--border-color)',
                        }}
                      >
                        <div>
                          <h3 style={{ marginBottom: '0.25rem' }}>{cls.activity_name}</h3>
                          <p
                            className="text-secondary"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              fontSize: '0.9rem',
                              marginTop: '0.25rem',
                            }}
                          >
                            <Clock size={16} /> {cls.start_time.substring(0, 5)} hs -{' '}
                            {cls.end_time.substring(0, 5)} hs
                          </p>
                          {!hasActivePlan && cls.base_price > 0 && (
                            <p className="student-dropin-price">
                              Clase suelta: {formatDropinPrice(cls.base_price)}
                            </p>
                          )}
                        </div>

                        <div>
                          {isPast ? (
                            <span
                              style={{
                                color: 'var(--text-secondary)',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                              }}
                            >
                              {reservation?.status === 'present' ? (
                                <>
                                  <CheckCircle size={18} color="var(--success-color)" /> Asististe
                                </>
                              ) : reservation?.status === 'absent' ? (
                                <>
                                  <XCircle size={18} color="var(--error-color)" /> Faltaste
                                </>
                              ) : (
                                'Finalizada'
                              )}
                            </span>
                          ) : reservation ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                              {reservation.payment_status === 'pending' ? (
                                <span className="student-payment-badge student-payment-badge--pending">
                                  Pendiente de pago
                                </span>
                              ) : reservation.payment_status === 'paid' ? (
                                <span className="student-payment-badge student-payment-badge--paid">
                                  Pagada
                                </span>
                              ) : (
                                <span
                                  style={{
                                    color: 'var(--success-color)',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                  }}
                                >
                                  <CheckCircle size={18} /> Reservado
                                </span>
                              )}
                              <Button
                                variant="secondary"
                                className="student-cancel-btn"
                                disabled={!canCancel}
                                onClick={() =>
                                  setReservationToCancel({
                                    id: reservation.id,
                                    activityName: cls.activity_name,
                                    dayName: DAYS_MAP[cls.day_of_week],
                                  })
                                }
                              >
                                Cancelar reserva
                              </Button>
                              {!canCancel && (
                                <span className="student-cancel-hint">{CANCEL_CUTOFF_HINT}</span>
                              )}
                            </div>
                          ) : hasActivePlan ? (
                            <Button
                              variant="primary"
                              onClick={() => enroll(cls.id, classDate)}
                              disabled={!isActivityAvailable(cls.activity_name, planLimits)}
                            >
                              Reservar Lugar
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              className="student-reserve-btn"
                              onClick={() => enroll(cls.id, classDate, cls.base_price)}
                              disabled={cls.base_price <= 0}
                            >
                              {cls.base_price > 0
                                ? `Reservar ${formatDropinPrice(cls.base_price)} — clase suelta`
                                : 'Requiere plan'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmModal
        isOpen={!!reservationToCancel}
        title="Cancelar Reserva"
        message={
          reservationToCancel
            ? `¿Querés cancelar tu lugar en ${reservationToCancel.activityName} el ${reservationToCancel.dayName}? Se libera tu cupo.`
            : ''
        }
        confirmText="Sí, cancelar"
        cancelText="Volver"
        isDestructive={true}
        onConfirm={confirmCancel}
        onCancel={() => setReservationToCancel(null)}
      />
    </div>
  );
}
