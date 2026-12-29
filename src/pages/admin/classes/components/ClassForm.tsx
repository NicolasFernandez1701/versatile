import { useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useClassForm } from '@/core/hooks/shared/useClassForm';
import type { ClassFormProps } from './ClassForm.types';
import '../ClassForm.css';

const days = [
  { label: 'Domingo', value: 0 },
  { label: 'Lunes', value: 1 },
  { label: 'Martes', value: 2 },
  { label: 'Miércoles', value: 3 },
  { label: 'Jueves', value: 4 },
  { label: 'Viernes', value: 5 },
  { label: 'Sábado', value: 6 }
];

export function ClassForm({ teachers, onSuccess, initialData }: ClassFormProps) {
  const {
    activityName,
    slots,
    maxCapacity,
    basePrice,
    specialties,
    loading,
    slotsLoading,
    error,
    setActivityName,
    setMaxCapacity,
    setBasePrice,
    updateSlot,
    addSlot,
    duplicateSlot,
    removeSlot,
    handleSubmit,
  } = useClassForm({ initialData, onSuccess });

  const [showDropdown, setShowDropdown] = useState(false);
  const isEdit = Boolean(initialData?.id);
  const filteredSpecialties = specialties.filter((s) =>
    s.name.toLowerCase().includes(activityName.toLowerCase()),
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSubmit();
  };

  return (
    <form className="class-form" onSubmit={onSubmit}>
      <div className="form-group class-form-activity-group">
        <label>Actividad</label>
        <input
          type="text"
          placeholder="Ej: Funcional, Yoga"
          required
          value={activityName}
          onChange={(e) => setActivityName(e.target.value)}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
        />

        {showDropdown && filteredSpecialties.length > 0 && (
          <div className="autocomplete-dropdown">
            {filteredSpecialties.map((s) => (
              <div
                key={s.id}
                className="autocomplete-option"
                onClick={() => {
                  setActivityName(s.name);
                  setShowDropdown(false);
                }}
              >
                {s.name}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="class-slots-section">
        <div className="class-slots-section__header">
          <label>Horarios</label>
          <span className="text-secondary class-slots-section__hint">
            {slots.length} {slots.length === 1 ? 'horario' : 'horarios'}
          </span>
        </div>

        {isEdit && (
          <p className="text-secondary class-slots-section__note">
            Se editan todos los horarios de la actividad juntos. Los horarios que
            quites se desactivan y conservan su historial de asistencia y
            comisiones.
          </p>
        )}

        {slotsLoading && (
          <p className="text-secondary class-slots-section__note">
            Cargando los horarios de la actividad...
          </p>
        )}

        <div className="class-slots-list">
          {slots.map((slot, index) => (
            <div key={slot.key} className="class-slot">
              <div className="class-slot__header">
                <span className="class-slot__title">Horario {index + 1}</span>
                <div className="class-slot__actions">
                  <button
                    type="button"
                    className="class-slot__icon-btn"
                    title="Duplicar horario"
                    aria-label={`Duplicar horario ${index + 1}`}
                    onClick={() => duplicateSlot(slot.key)}
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    type="button"
                    className="class-slot__icon-btn class-slot__icon-btn--danger"
                    title={slots.length === 1 ? 'Debe existir al menos un horario' : 'Quitar horario'}
                    aria-label={`Quitar horario ${index + 1}`}
                    disabled={slots.length === 1}
                    onClick={() => removeSlot(slot.key)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div className="form-row class-slot__row">
                <div className="form-group">
                  <label htmlFor={`slot-${slot.key}-day`}>Día</label>
                  <select
                    id={`slot-${slot.key}-day`}
                    value={slot.day_of_week}
                    onChange={(e) =>
                      updateSlot(slot.key, { day_of_week: Number(e.target.value) })
                    }
                  >
                    {days.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor={`slot-${slot.key}-teacher`}>Profesora</label>
                  <select
                    id={`slot-${slot.key}-teacher`}
                    value={slot.teacher_id}
                    onChange={(e) => updateSlot(slot.key, { teacher_id: e.target.value })}
                  >
                    <option value="">Seleccionar Profesora</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row class-slot__row">
                <div className="form-group">
                  <label htmlFor={`slot-${slot.key}-start`}>Inicio (HH:MM)</label>
                  <input
                    id={`slot-${slot.key}-start`}
                    type="time"
                    value={slot.start_time}
                    onChange={(e) => updateSlot(slot.key, { start_time: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor={`slot-${slot.key}-end`}>Fin (HH:MM)</label>
                  <input
                    id={`slot-${slot.key}-end`}
                    type="time"
                    value={slot.end_time}
                    onChange={(e) => updateSlot(slot.key, { end_time: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row class-slot__row">
                <div className="form-group">
                  <label htmlFor={`slot-${slot.key}-commission`}>
                    Comisión Profesora (%)
                  </label>
                  <input
                    id={`slot-${slot.key}-commission`}
                    type="number"
                    min="0"
                    max="100"
                    value={slot.teacher_commission_pct}
                    onChange={(e) =>
                      updateSlot(slot.key, {
                        teacher_commission_pct: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <button type="button" className="class-slots-add" onClick={addSlot}>
          <Plus size={16} />
          <span>Agregar horario</span>
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="form-row class-form-row">
        <div className="form-group">
          <label htmlFor="class-capacity">Capacidad</label>
          <input
            id="class-capacity"
            type="number"
            required
            min="1"
            value={maxCapacity}
            onChange={(e) => setMaxCapacity(Number(e.target.value))}
          />
        </div>

        <div className="form-group">
          <label htmlFor="class-base-price">Precio de clase suelta (sin plan)</label>
          <input
            id="class-base-price"
            type="number"
            required
            min="0"
            step="0.01"
            value={basePrice}
            onChange={(e) => setBasePrice(Number(e.target.value))}
          />
          <small className="text-secondary class-form-hint">
            Se cobra cuando un alumno sin plan reserva esta clase suelta.
          </small>
        </div>
      </div>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading
          ? 'Guardando...'
          : isEdit
            ? 'Guardar Actividad'
            : 'Guardar Clase'}
      </button>
    </form>
  );
}
