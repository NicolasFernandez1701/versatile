import { useState, useCallback, useMemo } from 'react';
import { financesService, classesService } from '@/core/services';
import { useAuthStore } from '@/core/store/useAuthStore';
import { useAlert } from '@/ui/useAlert';
import { useAsyncResource } from '@/core/hooks/shared/useAsyncResource';
import type { ClassEntity } from '@/core/types/classes.types';
import type {
  DropinPaymentMethod,
  StudentWithPlan,
  UseDropinSaleParams,
  UseDropinSaleResult,
} from '@/core/types/finances.types';

function todayIso(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function useDropinSale({
  isOpen,
  onClose,
  onSuccess,
}: UseDropinSaleParams): UseDropinSaleResult {
  const { showError, showSuccess } = useAlert();
  const { current_studio_id } = useAuthStore();

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [reservationDate, setReservationDate] = useState(todayIso);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<DropinPaymentMethod>('efectivo');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [previousOpen, setPreviousOpen] = useState(isOpen);
  if (previousOpen !== isOpen) {
    setPreviousOpen(isOpen);
    if (isOpen) {
      setSelectedStudentId('');
      setSelectedClassId('');
      setReservationDate(todayIso());
      setAmount('');
      setPaymentMethod('efectivo');
    }
  }

  const studentsResource = useAsyncResource<StudentWithPlan[]>(
    async () => {
      if (!current_studio_id) throw new Error('useDropinSale requires a studio id');
      return financesService.getStudentsWithPlans(current_studio_id);
    },
    [current_studio_id],
    {
      enabled: isOpen && !!current_studio_id,
      onError: (error) => {
        console.error(error);
      },
    },
  );

  const classesResource = useAsyncResource<ClassEntity[]>(
    async () => {
      if (!current_studio_id) throw new Error('useDropinSale requires a studio id');
      return classesService.getClasses(current_studio_id);
    },
    [current_studio_id],
    {
      enabled: isOpen && !!current_studio_id,
      onError: (error) => {
        console.error(error);
      },
    },
  );

  const students = useMemo(() => studentsResource.data ?? [], [studentsResource.data]);
  const classesList = useMemo(() => classesResource.data ?? [], [classesResource.data]);

  const selectStudent = useCallback((studentId: string) => {
    setSelectedStudentId(studentId);
  }, []);

  const selectClass = useCallback(
    (classId: string) => {
      setSelectedClassId(classId);
      const found = classesList.find((cls) => cls.id === classId);
      if (found && found.base_price != null) {
        setAmount(String(found.base_price));
      } else {
        setAmount('');
      }
    },
    [classesList],
  );

  const handleSubmit = useCallback(
    async (e: { preventDefault: () => void }) => {
      e.preventDefault();
      if (!selectedStudentId) {
        showError('Seleccione un alumno.');
        return;
      }
      if (!selectedClassId) {
        showError('Seleccione una clase.');
        return;
      }
      if (!reservationDate) {
        showError('Seleccione la fecha de la clase.');
        return;
      }
      if (amount !== '' && (Number.isNaN(Number(amount)) || Number(amount) < 0)) {
        showError('Monto inválido para la clase suelta');
        return;
      }

      setIsSubmitting(true);
      try {
        await financesService.sellDropin(
          selectedStudentId,
          selectedClassId,
          reservationDate,
          amount === '' ? undefined : Number(amount),
          paymentMethod,
        );
        showSuccess('Clase suelta registrada.');
        onSuccess();
        onClose();
      } catch (error: unknown) {
        showError(
          error instanceof Error ? error.message : 'No se pudo registrar la clase suelta',
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      selectedStudentId,
      selectedClassId,
      reservationDate,
      amount,
      paymentMethod,
      showError,
      showSuccess,
      onSuccess,
      onClose,
    ],
  );

  return {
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
  };
}
