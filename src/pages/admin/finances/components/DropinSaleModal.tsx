import { Check } from 'lucide-react';
import { useDropinSale } from '@/core/hooks/admin/useDropinSale';
import { Modal } from '@/ui';
import type { DropinPaymentMethod, DropinSaleModalProps } from '@/core/types/finances.types';

export function DropinSaleModal({ isOpen, onClose, onSuccess }: DropinSaleModalProps) {
  const {
    students,
    classesList,
    selectedStudentId,
    selectStudent,
    selectedClassId,
    selectClass,
    reservationDate,
    setReservationDate,
    amount,
    setAmount,
    paymentMethod,
    setPaymentMethod,
    isSubmitting,
    handleSubmit,
  } = useDropinSale({ isOpen, onClose, onSuccess });

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Registrar clase suelta" maxWidth="520px">
      <form onSubmit={handleSubmit} className="standard-form">
        <div className="form-group">
          <label htmlFor="dropin-student">Alumno</label>
          <select
            id="dropin-student"
            value={selectedStudentId}
            onChange={(e) => selectStudent(e.target.value)}
            required
          >
            <option value="">Seleccionar alumno...</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="dropin-class">Clase</label>
          <select
            id="dropin-class"
            value={selectedClassId}
            onChange={(e) => selectClass(e.target.value)}
            required
          >
            <option value="">Seleccionar clase...</option>
            {classesList.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.activity_name} - {cls.start_time.substring(0, 5)} hs
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="dropin-date">Fecha de la clase</label>
          <input
            id="dropin-date"
            type="date"
            value={reservationDate}
            onChange={(e) => setReservationDate(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="dropin-amount">Precio de la clase suelta ($)</label>
          <input
            id="dropin-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Precio de la clase"
          />
          <small className="text-secondary" style={{ display: 'block', marginTop: '0.35rem' }}>
            Se precarga el precio de la clase; podés ajustarlo si hace falta.
          </small>
        </div>

        <div className="form-group">
          <label htmlFor="dropin-method">Método de pago</label>
          <select
            id="dropin-method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as DropinPaymentMethod)}
          >
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
          </select>
        </div>

        <div
          className="form-actions"
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-color)',
            marginTop: '1rem',
          }}
        >
          <button
            type="submit"
            className="btn-primary"
            disabled={isSubmitting}
            style={{ minHeight: '44px' }}
          >
            <Check size={20} /> {isSubmitting ? 'Registrando...' : 'Registrar clase suelta'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
