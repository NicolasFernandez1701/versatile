import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OnboardingPage } from './OnboardingPage';

const mockSaveStudentOnboardingDetails = vi.hoisted(() => vi.fn());
const mockUpdatePassword = vi.hoisted(() => vi.fn());
const mockShowError = vi.hoisted(() => vi.fn());

vi.mock('@/core/services', () => ({
  usersService: {
    saveStudentOnboardingDetails: mockSaveStudentOnboardingDetails,
    updatePassword: mockUpdatePassword,
  },
}));

vi.mock('@/ui/useAlert', () => ({
  useAlert: () => ({ showError: mockShowError }),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/onboarding?step=1']}>
      <OnboardingPage />
    </MemoryRouter>,
  );
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveStudentOnboardingDetails.mockResolvedValue(undefined);
  });

  it('starts on step 1 with personal data and renders no password inputs', () => {
    const { container } = renderPage();

    expect(screen.getByText('1. Datos Personales')).toBeInTheDocument();
    expect(screen.getByText('Paso 1 de 5')).toBeInTheDocument();
    expect(screen.queryByText('Cambio de Contraseña')).not.toBeInTheDocument();
    expect(screen.queryByText(/contraseña/i)).not.toBeInTheDocument();
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(container.querySelector('.progress-bar')).toHaveStyle({ width: '20%' });
  });

  it('advances from personal data to the medical history step (step 2 of 5)', async () => {
    const { container } = renderPage();

    fireEvent.change(screen.getByLabelText(/Documento de Identidad/i), { target: { value: '12345678' } });
    fireEvent.change(screen.getByLabelText(/Fecha de Nacimiento/i), { target: { value: '25/10/1990' } });
    fireEvent.change(screen.getByLabelText(/Dirección/i), { target: { value: 'Av. Siempre Viva 123' } });
    fireEvent.change(screen.getByLabelText(/Contacto de Emergencia \(Nombre\)/i), { target: { value: 'Jane Doe' } });
    fireEvent.change(screen.getByLabelText(/Contacto de Emergencia \(Teléfono\)/i), { target: { value: '555-1234' } });

    fireEvent.click(screen.getByText('Siguiente'));

    await waitFor(() =>
      expect(screen.getByText('2. Historial Médico y de Salud')).toBeInTheDocument(),
    );

    expect(screen.getByText('Paso 2 de 5')).toBeInTheDocument();
    expect(container.querySelector('.progress-bar')).toHaveStyle({ width: '40%' });
    expect(mockUpdatePassword).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });
});
