import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { StudentCard } from './StudentCard';

const baseProps = {
  name: 'Juan Pérez',
  plan: 'Plan Full',
  status: 'Al Día' as const,
  onPress: vi.fn(),
};

describe('StudentCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('no muestra acción de desvincular cuando onDelete no está definido', () => {
    const { container } = render(<StudentCard {...baseProps} />);

    expect(container.querySelector('[title="Desvincular del estudio"]')).toBeNull();
  });

  it('muestra la acción de desvincular cuando onDelete está definido y no navega a editar', () => {
    const onDelete = vi.fn();
    const { container } = render(<StudentCard {...baseProps} onDelete={onDelete} />);

    const unlinkButton = container.querySelector<HTMLButtonElement>('[title="Desvincular del estudio"]');
    expect(unlinkButton).not.toBeNull();

    fireEvent.click(unlinkButton as HTMLButtonElement);

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(baseProps.onPress).not.toHaveBeenCalled();
  });

  it('no muestra acción de gestionar roles cuando onManageRoles no está definido', () => {
    const { container } = render(<StudentCard {...baseProps} />);

    expect(container.querySelector('[title="Gestionar roles"]')).toBeNull();
  });

  it('muestra la acción de gestionar roles y no navega a editar', () => {
    const onManageRoles = vi.fn();
    const { container } = render(
      <StudentCard {...baseProps} onManageRoles={onManageRoles} />,
    );

    const manageButton = container.querySelector<HTMLButtonElement>('[title="Gestionar roles"]');
    expect(manageButton).not.toBeNull();

    fireEvent.click(manageButton as HTMLButtonElement);

    expect(onManageRoles).toHaveBeenCalledTimes(1);
    expect(baseProps.onPress).not.toHaveBeenCalled();
  });
});
