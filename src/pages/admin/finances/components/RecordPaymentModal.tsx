
import { Check, AlertTriangle } from 'lucide-react';
import { useRecordPayment } from '@/core/hooks/admin/useRecordPayment';
import { formatCurrency } from '@/core/utils/formatCurrency';
import { Modal } from '@/ui';
import '../finances.css';
import type { RecordPaymentModalProps } from './RecordPaymentModal.types';

export function RecordPaymentModal({ isOpen, onClose, onSuccess }: RecordPaymentModalProps) {
  const payment = useRecordPayment({ isOpen, onClose, onSuccess });

  const {
    students,
    selectedStudentId,
    selectStudent,
    availablePlans,
    paymentMethod,
    setPaymentMethod,
    applyLateFee,
    setApplyLateFee,
    amountOverride,
    setAmountOverride,
    isSubmitting,
    isPlanChange,
    isPlanAssignment,
    setIsPlanChange,
    newPlanId,
    setNewPlanId,
    currentPlan,
    selectedPlan,
    finalAmount,
    isAfter10th,
    today,
    calculation,
    calculationLoading,
    calculationError,
    handleSubmit,
  } = payment;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Registrar Cobro" maxWidth="850px">
      <div className="payment-grid payment-grid--modal">
        {/* Formulario Principal */}
        <form id="record-payment-form" onSubmit={handleSubmit} className="standard-form">
          <div className="form-group">
            <label>Alumno</label>
            <select
              value={selectedStudentId}
              onChange={(e) => selectStudent(e.target.value)}
              required
              aria-label="Alumno"
            >
              <option value="">Seleccionar alumno...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {`${s.full_name} ${s.plans ? `(${s.plans.name})` : '(Sin Plan)'}`}
                </option>
              ))}
            </select>
            {isPlanAssignment && (
              <small className="text-secondary payment-hint">
                <AlertTriangle size={14} className="payment-hint-icon" />{' '}
                El alumno no tiene plan. Asigná uno para registrar el cobro.
              </small>
            )}
          </div>

          <div className="form-group">
            <label>Método de Pago</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'efectivo' | 'transferencia')}>
              <option value="transferencia">Transferencia / MercadoPago</option>
              <option value="efectivo">Efectivo (-15%)</option>
            </select>
          </div>

          <div
            className="form-group checkbox-group finance-callout finance-callout--warning"
          >
            <label>
              <input
                type="checkbox"
                checked={applyLateFee}
                onChange={(e) => setApplyLateFee(e.target.checked)}
              />
              Aplicar recargo por mora (+20%)
            </label>
            <small className="text-secondary payment-hint">
              Hoy es día {today.getDate()}. {isAfter10th ? 'Corresponde mora.' : 'Aún en término.'}
            </small>
          </div>

          {payment.selectedStudentId && currentPlan && (
            <div
              className="form-group checkbox-group finance-callout finance-callout--info"
            >
              <label>
                <input
                  type="checkbox"
                  checked={isPlanChange}
                  aria-label="Cambiar plan"
                  onChange={(e) => {
                    setIsPlanChange(e.target.checked);
                    if (!e.target.checked) setNewPlanId('');
                  }}
                />
                Cambiar plan
              </label>
              <small className="text-secondary payment-hint">
                Plan actual: {currentPlan.name}. Al cambiar se registrará un pago prorrateado por el nuevo plan.
              </small>
            </div>
          )}

          {(isPlanAssignment || isPlanChange) && (
            <div className="form-group">
              <label>{isPlanAssignment ? 'Plan a Asignar' : 'Nuevo Plan'}</label>
              <select
                value={newPlanId}
                onChange={(e) => setNewPlanId(e.target.value)}
                required
                aria-label={isPlanAssignment ? 'Plan a Asignar' : 'Nuevo Plan'}
              >
                <option value="">
                  {isPlanAssignment ? 'Seleccionar plan...' : 'Seleccionar nuevo plan...'}
                </option>
                {availablePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (${p.price})
                  </option>
                ))}
              </select>
              {availablePlans.length === 0 && (
                <small role="alert" className="payment-hint payment-hint--error">
                  No hay planes activos en este estudio. Creá o activá un plan en Planes antes de
                  registrar el cobro.
                </small>
              )}
            </div>
          )}

          <div className="form-group payment-override-group">
            <label htmlFor="payment-amount-override">Ajuste manual del monto (opcional)</label>
            <input
              id="payment-amount-override"
              type="number"
              value={amountOverride}
              onChange={(e) => setAmountOverride(e.target.value)}
              placeholder={
                calculation
                  ? `Automático: ${formatCurrency(calculation.total)}`
                  : ''
              }
            />
            <small className="text-secondary payment-hint payment-hint--compact">
              Dejálo vacío para usar el total calculado automáticamente.
            </small>
          </div>

          {payment.selectedStudentId && selectedPlan && !calculation && !calculationLoading && calculationError && (
            <div className="form-group payment-calculation-error" role="alert">
              No se pudo calcular el cobro: {calculationError.message}
            </div>
          )}
        </form>

        {/* Panel de Desglose (Preview) */}
        {payment.selectedStudentId && selectedPlan && calculation ? (
          <div className="breakdown-panel">
            <h3 className="breakdown-title">Desglose Financiero</h3>

            {isPlanChange && (
              <div className="breakdown-row breakdown-row--highlight">
                <span>Cambio de plan</span>
                <span>{currentPlan?.name} → {selectedPlan.name}</span>
              </div>
            )}

            {isPlanAssignment && (
              <div className="breakdown-row breakdown-row--highlight">
                <span>Plan asignado</span>
                <span>{selectedPlan.name}</span>
              </div>
            )}

            <div className="breakdown-rows">
              <div className="breakdown-row">
                <span className="text-secondary">Plan Base ({selectedPlan.name})</span>
                <span>{formatCurrency(calculation.proratedBase)}</span>
              </div>

              {payment.promoDiscountPct > 0 && (
                <div className="breakdown-row breakdown-row--success">
                  <span>Promo {payment.promoDiscountPct}% OFF</span>
                  <span>-{formatCurrency(calculation.promoDiscountAmount)}</span>
                </div>
              )}

              {paymentMethod === 'efectivo' && (
                <div className="breakdown-row breakdown-row--success">
                  <span>Desc. Efectivo (15%)</span>
                  <span>-{formatCurrency(calculation.cashDiscountAmount)}</span>
                </div>
              )}

              {applyLateFee && (
                <div className="breakdown-row breakdown-row--error">
                  <span>Recargo por Mora (20%)</span>
                  <span>+{formatCurrency(calculation.lateFeeAmount)}</span>
                </div>
              )}

              <div className="breakdown-divider"></div>

              <div className="breakdown-total">
                <span>Total calculado automáticamente</span>
                <span>{formatCurrency(calculation.total)}</span>
              </div>

              {amountOverride !== '' && (
                <div className="breakdown-total breakdown-total--override">
                  <span>Total a cobrar</span>
                  <span>{formatCurrency(finalAmount)}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="breakdown-panel breakdown-placeholder">
            <p className="breakdown-placeholder-text">
              Seleccione un alumno para visualizar
              <br />
              el desglose de la cuota.
            </p>
          </div>
        )}
      </div>

      <div className="form-actions payment-actions">
        <button
          type="submit"
          form="record-payment-form"
          disabled={
            !selectedPlan ||
            !calculation ||
            calculationLoading ||
            isSubmitting ||
            ((isPlanChange || isPlanAssignment) && !newPlanId)
          }
          className="btn-primary payment-submit-btn"
        >
          <Check size={20} /> {isSubmitting ? 'Registrando...' : 'Registrar Pago'}
        </button>
      </div>
    </Modal>
  );
}
