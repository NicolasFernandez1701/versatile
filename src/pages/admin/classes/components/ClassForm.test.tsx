import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ClassForm } from './ClassForm';
import type { Profile, ClassEntity } from '@/core/types/classes.types';

const mockGetSpecialties = vi.hoisted(() => vi.fn());
const mockCreateSlots = vi.hoisted(() => vi.fn());
const mockUpdateClass = vi.hoisted(() => vi.fn());
const mockDeactivateClass = vi.hoisted(() => vi.fn());
const mockGetClassesByActivity = vi.hoisted(() => vi.fn());
const mockIsTimeRangeValid = vi.hoisted(() => vi.fn((start: string, end: string) => end > start));
const mockOnSuccess = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: { getSpecialties: mockGetSpecialties },
  classesService: {
    createSlots: mockCreateSlots,
    updateClass: mockUpdateClass,
    deactivateClass: mockDeactivateClass,
    getClassesByActivity: mockGetClassesByActivity,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
}));

vi.mock('@/core/utils/validation', () => ({
  isTimeRangeValid: mockIsTimeRangeValid,
}));

const mockTeachers: Profile[] = [
  { id: 't1', full_name: 'María Gómez' },
  { id: 't2', full_name: 'Ana López' },
];

const mockSpecialties = [
  { id: 's1', name: 'Yoga' },
  { id: 's2', name: 'Funcional' },
  { id: 's3', name: 'Pilates' },
];

describe('ClassForm (multi-slot)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSpecialties.mockResolvedValue([]);
    mockCreateSlots.mockResolvedValue(undefined);
    mockUpdateClass.mockResolvedValue(undefined);
    mockDeactivateClass.mockResolvedValue(undefined);
    mockGetClassesByActivity.mockResolvedValue([]);
  });

  const renderForm = (overrides: Partial<{
    teachers: Profile[];
    onSuccess: () => void;
    initialData?: Partial<ClassEntity>;
  }> = {}) => {
    const props = {
      teachers: mockTeachers,
      onSuccess: mockOnSuccess,
      ...overrides,
    };
    return render(<ClassForm {...props} />);
  };

  it('Renderiza todos los campos del form', async () => {
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    expect(
      screen.getByPlaceholderText('Ej: Funcional, Yoga')
    ).toBeInTheDocument();
    expect(screen.getByText('Horarios')).toBeInTheDocument();
    expect(screen.getByText('Profesora')).toBeInTheDocument();
    expect(screen.getByText('Inicio (HH:MM)')).toBeInTheDocument();
    expect(screen.getByText('Fin (HH:MM)')).toBeInTheDocument();
    expect(screen.getByText('Capacidad')).toBeInTheDocument();
    expect(screen.getByText('Precio de clase suelta (sin plan)')).toBeInTheDocument();
    expect(
      screen.getByText('Se cobra cuando un alumno sin plan reserva esta clase suelta.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Comisión Profesora (%)')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Guardar Clase' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agregar horario/ })).toBeInTheDocument();
  });

  it('valida que el precio de la clase suelta sea mayor a 0', async () => {
    renderForm();

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.change(activityInput, { target: { value: 'Yoga' } });
    fireEvent.change(screen.getByDisplayValue('Seleccionar Profesora'), { target: { value: 't1' } });
    fireEvent.change(screen.getByLabelText('Precio de clase suelta (sin plan)'), {
      target: { value: '0' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Clase' }));

    await waitFor(() => {
      expect(
        screen.getByText('El precio de la clase suelta debe ser mayor a 0.'),
      ).toBeInTheDocument();
    });
    expect(mockCreateSlots).not.toHaveBeenCalled();
  });

  it('Carga specialties al montar (verificar que se llamó getSpecialties)', async () => {
    mockGetSpecialties.mockResolvedValueOnce(mockSpecialties);
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });
  });

  it('Autocomplete dropdown: escribe en actividad, muestra opciones filtradas', async () => {
    mockGetSpecialties.mockResolvedValue(mockSpecialties);
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.focus(activityInput);

    await waitFor(() => {
      expect(screen.getByText('Yoga')).toBeInTheDocument();
    });
    expect(screen.getByText('Funcional')).toBeInTheDocument();
    expect(screen.getByText('Pilates')).toBeInTheDocument();

    fireEvent.change(activityInput, { target: { value: 'Yo' } });

    await waitFor(() => {
      expect(screen.getByText('Yoga')).toBeInTheDocument();
    });
    expect(screen.queryByText('Funcional')).not.toBeInTheDocument();
    expect(screen.queryByText('Pilates')).not.toBeInTheDocument();
  });

  it('Seleccionar opción del autocomplete: se llena el campo y se cierra dropdown', async () => {
    mockGetSpecialties.mockResolvedValue(mockSpecialties);
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.focus(activityInput);

    await waitFor(() => {
      expect(screen.getByText('Yoga')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Yoga'));

    expect(activityInput).toHaveValue('Yoga');
    expect(screen.queryByText('Funcional')).not.toBeInTheDocument();
  });

  it('Submit crea una clase con el slot por defecto', async () => {
    renderForm();

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.change(activityInput, { target: { value: 'Yoga' } });

    fireEvent.change(screen.getByDisplayValue('Seleccionar Profesora'), {
      target: { value: 't1' },
    });

    fireEvent.change(screen.getByDisplayValue('18:00'), {
      target: { value: '09:00' },
    });
    fireEvent.change(screen.getByDisplayValue('19:00'), {
      target: { value: '10:00' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Clase' }));

    await waitFor(() => {
      expect(mockCreateSlots).toHaveBeenCalledWith('Yoga', [
        expect.objectContaining({
          day_of_week: 1,
          teacher_id: 't1',
          start_time: '09:00',
          end_time: '10:00',
          capacity: 15,
          base_price: 5000,
          teacher_commission_pct: 50,
        }),
      ]);
      expect(mockOnSuccess).toHaveBeenCalled();
    });
  });

  it('S1-S3: crea N slots con distinto día, hora, profesora y comisión', async () => {
    renderForm();

    fireEvent.change(screen.getByPlaceholderText('Ej: Funcional, Yoga'), {
      target: { value: 'Stretching' },
    });

    // Slot 1: Lunes 18:30 con María (40%)
    fireEvent.change(screen.getByDisplayValue('Seleccionar Profesora'), {
      target: { value: 't1' },
    });
    fireEvent.change(screen.getByDisplayValue('50'), { target: { value: '40' } });
    fireEvent.change(screen.getByDisplayValue('18:00'), { target: { value: '18:30' } });

    // Agregar slot 2: Miércoles 09:00 con Ana (55%). El único select sin
    // profesora asignada es el del slot nuevo.
    fireEvent.click(screen.getByRole('button', { name: /Agregar horario/ }));
    fireEvent.change(screen.getByDisplayValue('Seleccionar Profesora'), {
      target: { value: 't2' },
    });
    fireEvent.change(screen.getAllByDisplayValue('Lunes')[1], {
      target: { value: '3' },
    });
    // Slot 2 keeps the defaults: its start (18:00) is now unique, both ends read 19:00
    fireEvent.change(screen.getByDisplayValue('18:00'), {
      target: { value: '09:00' },
    });
    fireEvent.change(screen.getAllByDisplayValue('19:00')[1], {
      target: { value: '10:00' },
    });
    // Slot 2's commission still reads the default 50 (slot 1 was set to 40)
    fireEvent.change(screen.getByDisplayValue('50'), {
      target: { value: '55' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Clase' }));

    await waitFor(() => {
      expect(mockCreateSlots).toHaveBeenCalledTimes(1);
      const [activityName, records] = mockCreateSlots.mock.calls[0];
      expect(activityName).toBe('Stretching');
      expect(records).toHaveLength(2);
      expect(records[0]).toMatchObject({
        day_of_week: 1,
        teacher_id: 't1',
        teacher_commission_pct: 40,
      });
      expect(records[1]).toMatchObject({
        day_of_week: 3,
        teacher_id: 't2',
        teacher_commission_pct: 55,
      });
      expect(mockOnSuccess).toHaveBeenCalled();
    });
  });

  it('Duplicar horario copia el slot y permite editarlo', async () => {
    renderForm();

    fireEvent.change(screen.getByDisplayValue('Seleccionar Profesora'), {
      target: { value: 't1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Duplicar horario 1/ }));

    // Both slots show the copied teacher; none is left unassigned
    expect(screen.getAllByDisplayValue('María Gómez')).toHaveLength(2);
    expect(screen.queryByDisplayValue('Seleccionar Profesora')).not.toBeInTheDocument();
    expect(screen.getByText('2 horarios')).toBeInTheDocument();
  });

  it('Quitar horario elimina el slot y no puede dejar la lista vacía', async () => {
    renderForm();

    const removeBtn = screen.getByRole('button', { name: 'Quitar horario 1' });
    expect(removeBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Agregar horario/ }));
    expect(screen.getByText('2 horarios')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar horario 2' }));
    expect(screen.getByText('1 horario')).toBeInTheDocument();
    expect(screen.getAllByDisplayValue('Seleccionar Profesora')).toHaveLength(1);
  });

  it('bloquea submit sin profesora en un slot', async () => {
    renderForm();

    fireEvent.change(screen.getByPlaceholderText('Ej: Funcional, Yoga'), {
      target: { value: 'Yoga' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Clase' }));

    await waitFor(() => {
      expect(
        screen.getByText('El horario 1 no tiene profesora asignada.'),
      ).toBeInTheDocument();
    });
    expect(mockCreateSlots).not.toHaveBeenCalled();
  });

  it('Submit actualiza la actividad cuando hay initialData (edición en bloque)', async () => {
    const initialData: Partial<ClassEntity> = {
      id: 'cls-001',
      activity_name: 'Pilates',
      teacher_id: 't2',
      day_of_week: 5,
      start_time: '10:00',
      end_time: '11:00',
      capacity: 20,
      base_price: 6000,
      teacher_commission_pct: 40,
    };
    mockGetClassesByActivity.mockResolvedValueOnce([initialData as ClassEntity]);
    mockUpdateClass.mockResolvedValueOnce(undefined);

    renderForm({ initialData });

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Ej: Funcional, Yoga')).toHaveValue('Pilates');
    });
    expect(mockGetClassesByActivity).toHaveBeenCalledWith('Pilates');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Actividad' }));

    await waitFor(() => {
      expect(mockUpdateClass).toHaveBeenCalledWith(
        'cls-001',
        expect.objectContaining({
          activity_name: 'Pilates',
          teacher_id: 't2',
        })
      );
      expect(mockCreateSlots).not.toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalled();
    });
  });

  it('S4: en edición carga los otros horarios de la actividad y guarda el diff', async () => {
    const rowA: ClassEntity = {
      id: 'cls-001',
      activity_name: 'Stretching',
      teacher_id: 't1',
      day_of_week: 1,
      start_time: '18:30',
      end_time: '19:30',
      capacity: 12,
      base_price: 5500,
      teacher_commission_pct: 40,
      is_active: true,
    };
    const rowB: ClassEntity = {
      ...rowA,
      id: 'cls-002',
      day_of_week: 3,
      start_time: '09:00',
      end_time: '10:00',
      teacher_id: 't2',
    };
    mockGetClassesByActivity.mockResolvedValueOnce([rowA, rowB]);

    renderForm({ initialData: rowA });

    await waitFor(() => {
      expect(screen.getByText('2 horarios')).toBeInTheDocument();
    });

    // Quitar el slot 2 (cls-002) y guardar
    fireEvent.click(screen.getByRole('button', { name: 'Quitar horario 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Actividad' }));

    await waitFor(() => {
      // cls-001 sigue: se actualiza; cls-002 se desactiva (nunca delete)
      expect(mockUpdateClass).toHaveBeenCalledWith(
        'cls-001',
        expect.objectContaining({ activity_name: 'Stretching' }),
      );
      expect(mockDeactivateClass).toHaveBeenCalledWith('cls-002');
      expect(mockOnSuccess).toHaveBeenCalled();
    });
  });

  it('Loading deshabilita botón durante el submit', async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mockCreateSlots.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    renderForm();

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.change(activityInput, { target: { value: 'Yoga' } });
    const teacherSelect = screen.getByDisplayValue('Seleccionar Profesora');
    fireEvent.change(teacherSelect, { target: { value: 't1' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Clase' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardando...' })).toBeDisabled();
    });

    resolveCreate(undefined);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardar Clase' })).toBeEnabled();
    });
  });

  it('initialData precarga los valores', async () => {
    const initialData: Partial<ClassEntity> = {
      activity_name: 'Pilates',
      teacher_id: 't2',
      day_of_week: 5,
      start_time: '10:00',
      end_time: '11:00',
      capacity: 20,
      base_price: 6000,
      teacher_commission_pct: 40,
    };

    renderForm({ initialData });

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    await waitFor(() => {
      expect(activityInput).toHaveValue('Pilates');
    });

    expect(screen.getByDisplayValue('Ana López')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Viernes')).toBeInTheDocument();
    expect(screen.getByDisplayValue('10:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('11:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('20')).toBeInTheDocument();
    expect(screen.getByDisplayValue('6000')).toBeInTheDocument();
    expect(screen.getByDisplayValue('40')).toBeInTheDocument();
  });

  it('remount con nueva key: el primer frame muestra los valores de la nueva entidad', async () => {
    const entityA: Partial<ClassEntity> = {
      id: 'cls-a',
      activity_name: 'Yoga',
      teacher_id: 't1',
      day_of_week: 1,
      start_time: '09:00',
      end_time: '10:00',
      capacity: 20,
      base_price: 6000,
      teacher_commission_pct: 40,
    };
    const entityB: Partial<ClassEntity> = {
      id: 'cls-b',
      activity_name: 'Pilates',
      teacher_id: 't2',
      day_of_week: 5,
      start_time: '11:00',
      end_time: '12:00',
      capacity: 12,
      base_price: 7000,
      teacher_commission_pct: 30,
    };

    const { rerender } = render(
      <ClassForm
        key="entity-a"
        teachers={mockTeachers}
        initialData={entityA}
        onSuccess={mockOnSuccess}
      />
    );

    expect(screen.getByPlaceholderText('Ej: Funcional, Yoga')).toHaveValue('Yoga');

    rerender(
      <ClassForm
        key="entity-b"
        teachers={mockTeachers}
        initialData={entityB}
        onSuccess={mockOnSuccess}
      />
    );

    // First frame after the key remount: the new entity's values, no previous entity values.
    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    expect(activityInput).toHaveValue('Pilates');
    expect(activityInput).not.toHaveValue('Yoga');
    expect(screen.getByDisplayValue('11:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('12:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('12')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('09:00')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Viernes')).toBeInTheDocument();

    await waitFor(() => expect(mockGetSpecialties).toHaveBeenCalled());
  });

  it('remount sin initialData: una entidad nueva muestra los valores por defecto', async () => {
    const entityA: Partial<ClassEntity> = {
      id: 'cls-a',
      activity_name: 'Yoga',
      teacher_id: 't1',
      day_of_week: 1,
      start_time: '09:00',
      end_time: '10:00',
      capacity: 20,
      base_price: 6000,
      teacher_commission_pct: 40,
    };

    const { rerender } = render(
      <ClassForm
        key="edit"
        teachers={mockTeachers}
        initialData={entityA}
        onSuccess={mockOnSuccess}
      />
    );

    expect(screen.getByPlaceholderText('Ej: Funcional, Yoga')).toHaveValue('Yoga');

    rerender(
      <ClassForm key="new" teachers={mockTeachers} onSuccess={mockOnSuccess} />
    );

    // A brand-new entity must open with the defaults, not the previous entity's values.
    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    expect(activityInput).toHaveValue('');
    expect(activityInput).not.toHaveValue('Yoga');
    expect(screen.getByDisplayValue('18:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('19:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('15')).toBeInTheDocument();
    expect(screen.getByDisplayValue('5000')).toBeInTheDocument();
    expect(screen.getByDisplayValue('50')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Lunes')).toBeInTheDocument();

    await waitFor(() => expect(mockGetSpecialties).toHaveBeenCalled());
  });

  it('Teachers se renderizan en el select', async () => {
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    expect(screen.getByText('María Gómez')).toBeInTheDocument();
    expect(screen.getByText('Ana López')).toBeInTheDocument();
  });

  it('onChange de cada campo actualiza los valores del hook', async () => {
    renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    const activityInput = screen.getByPlaceholderText('Ej: Funcional, Yoga');
    fireEvent.change(activityInput, { target: { value: 'Spinning' } });
    expect(activityInput).toHaveValue('Spinning');

    const teacherSelect = screen.getByDisplayValue('Seleccionar Profesora');
    fireEvent.change(teacherSelect, { target: { value: 't2' } });
    expect(teacherSelect).toHaveValue('t2');

    const daySelect = screen.getByDisplayValue('Lunes');
    fireEvent.change(daySelect, { target: { value: '3' } });
    expect(daySelect).toHaveValue('3');

    const startTime = screen.getByDisplayValue('18:00');
    fireEvent.change(startTime, { target: { value: '07:00' } });
    expect(startTime).toHaveValue('07:00');

    const endTime = screen.getByDisplayValue('19:00');
    fireEvent.change(endTime, { target: { value: '08:00' } });
    expect(endTime).toHaveValue('08:00');

    const capacity = screen.getByDisplayValue('15');
    fireEvent.change(capacity, { target: { value: 25 } });
    expect(capacity).toHaveValue(25);

    const basePrice = screen.getByDisplayValue('5000');
    fireEvent.change(basePrice, { target: { value: 7000 } });
    expect(basePrice).toHaveValue(7000);

    const commission = screen.getByDisplayValue('50');
    fireEvent.change(commission, { target: { value: 30 } });
    expect(commission).toHaveValue(30);
  });

  it('end_time antes que start_time: rechaza submit y muestra error con el slot', async () => {
    mockIsTimeRangeValid.mockReturnValueOnce(false);
    const { container } = renderForm();

    await waitFor(() => {
      expect(mockGetSpecialties).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByPlaceholderText('Ej: Funcional, Yoga'), {
      target: { value: 'Yoga' },
    });
    const teacherSelect = screen.getByDisplayValue('Seleccionar Profesora');
    fireEvent.change(teacherSelect, { target: { value: 't1' } });

    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(
        screen.getByText('Horario 1: la hora de fin debe ser posterior a la de inicio.')
      ).toBeInTheDocument();
    });
    expect(mockCreateSlots).not.toHaveBeenCalled();
  });
});
