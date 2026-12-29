import { ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { useTeacherOnboarding } from '@/core/hooks/onboarding/useTeacherOnboarding';
import './onboarding.css';
import { Loader, Input, Button } from '@/ui';

export function TeacherOnboardingPage() {
  const onboarding = useTeacherOnboarding();
  const {
    step,
    totalSteps,
    isSubmitting,
    address,
    setAddress,
    dateInput,
    specialtiesList,
    specialtiesState,
    retrySpecialties,
    selectedSpecialties,
    toggleSpecialty,
    handleNext,
    handlePrev,
    handleSubmit,
  } = onboarding;

  return (
    <div className="onboarding-container">
      <div className="onboarding-card">
        <div className="onboarding-header">
          <h1>Hola Profesora!</h1>
          <p>Completá tu perfil para empezar a dar clases</p>
        </div>

        <div className="progress-container">
          <div className="progress-bar" style={{ width: `${(step / totalSteps) * 100}%` }}></div>
        </div>

        <div className="step-indicator">
          <span>
            Paso {step} de {totalSteps}
          </span>
          <span>{Math.round((step / totalSteps) * 100)}% Completado</span>
        </div>

        <div className="onboarding-content">
          {step === 1 && (
            <div className="step-content fade-in">
              <h3>1. Datos Personales</h3>
              <Input
                label="Dirección"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Ej: Av. San Martín 123"
              />
              <Input
                label="Fecha de Nacimiento (DD/MM/AAAA)"
                type="text"
                placeholder="Ej: 25/10/1990"
                value={dateInput.value}
                onChange={dateInput.handleChange}
              />
            </div>
          )}

          {step === 2 && (
            <div className="step-content fade-in">
              <h3>2. Especialidades</h3>
              <p className="text-secondary" style={{ marginBottom: '1.5rem' }}>
                Seleccioná las disciplinas en las que podés dictar clases.
              </p>

              {specialtiesState === 'loading' && (
                <Loader text="Cargando especialidades..." size="medium" />
              )}

              {specialtiesState === 'error' && (
                <div className="specialties-state-box">
                  <p>No se pudieron cargar las especialidades. Verificá tu conexión.</p>
                  <Button variant="secondary" onClick={retrySpecialties}>
                    Reintentar
                  </Button>
                </div>
              )}

              {specialtiesState === 'empty' && (
                <div className="specialties-state-box">
                  <p>
                    Todavía no hay especialidades cargadas en el estudio: las crea el
                    administrador al armar las clases. Avisale al admin para que las
                    cargue y volvé a intentar.
                  </p>
                  <Button variant="secondary" onClick={retrySpecialties}>
                    Reintentar
                  </Button>
                </div>
              )}

              {specialtiesState === 'ready' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {
                  specialtiesList.map((s) => (
                    <label
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.5rem',
                        background: 'var(--surface-color)',
                        borderRadius: '8px',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSpecialties.includes(s.id)}
                        onChange={() => toggleSpecialty(s.id)}
                        style={{ width: '20px', height: '20px' }}
                      />
                      <span>{s.name}</span>
                    </label>
                  ))
                }
              </div>
              )}
            </div>
          )}
        </div>

        <div className="onboarding-footer">
          {step > 1 ? (
            <Button
              variant="secondary"
              onClick={handlePrev}
              disabled={isSubmitting}
              icon={<ChevronLeft size={20} />}
            >
              Atrás
            </Button>
          ) : (
            <div></div>
          )}

          {step < totalSteps ? (
            <Button
              variant="primary"
              onClick={handleNext}
              loading={isSubmitting}
              icon={<ChevronRight size={20} />}
            >
              Siguiente
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={handleSubmit}
              loading={isSubmitting}
              disabled={specialtiesState !== 'ready'}
              icon={<Check size={18} />}
            >
              Finalizar Perfil
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
