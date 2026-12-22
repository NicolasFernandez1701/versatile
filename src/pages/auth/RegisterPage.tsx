import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useRegisterForm } from '@/core/hooks/auth/useRegisterForm';
import { Button } from '@/ui';
import './auth.css';
import './register.css';

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialEmail = searchParams.get('email') ?? '';
  const {
    email,
    fullName,
    password,
    confirmPassword,
    loading,
    error,
    success,
    signedIn,
    alreadyRegistered,
    setEmail,
    setFullName,
    setPassword,
    setConfirmPassword,
    handleSubmit,
  } = useRegisterForm({ initialEmail });

  useEffect(() => {
    if (signedIn) navigate('/');
  }, [signedIn, navigate]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSubmit();
  };

  return (
    <div className="auth-container">
      <div className="auth-scroll-content">
        <div className="auth-logo-container">
          <img src="/versatile-logo.png" alt="Versatile Logo" className="auth-logo-image" />
        </div>

        <div className="auth-form-container">
          {success ? (
            <>
              <h2 className="auth-form-title">¡Cuenta creada!</h2>
              <div className="auth-success-message">
                ¡Listo! Revisá tu casilla (y spam) para confirmar tu email. Después volvés acá y
                entrás con tu clave.
              </div>
              <p className="auth-footer">
                <Link to="/login" className="auth-link">
                  Volver a iniciar sesión
                </Link>
              </p>
            </>
          ) : (
            <>
              <h2 className="auth-form-title">Creá tu cuenta</h2>
              <p className="auth-form-subtitle">
                Completá tus datos para activar tu invitación
              </p>

              <form onSubmit={onSubmit} className="auth-form">
                {error && <div className="auth-error-message">{error}</div>}
                {alreadyRegistered && (
                  <p className="auth-hint">
                    Ya existe una cuenta con este email.{' '}
                    <Link to="/login" className="auth-link">
                      Iniciá sesión
                    </Link>
                  </p>
                )}

                <div className="auth-input-group">
                  <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="auth-input"
                    autoComplete="email"
                  />
                </div>

                <div className="auth-input-group">
                  <input
                    type="text"
                    placeholder="Nombre completo"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="auth-input"
                    autoComplete="name"
                  />
                </div>

                <div className="auth-input-group">
                  <input
                    type="password"
                    placeholder="Contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="auth-input"
                    autoComplete="new-password"
                  />
                </div>

                <div className="auth-input-group">
                  <input
                    type="password"
                    placeholder="Confirmar contraseña"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="auth-input"
                    autoComplete="new-password"
                  />
                </div>

                <p className="auth-field-hint">
                  Mínimo 8 caracteres, con al menos una letra y un número.
                </p>

                <Button type="submit" loading={loading} className="auth-submit-btn">
                  Crear cuenta
                </Button>
              </form>

              <p className="auth-footer">
                ¿Ya tenés cuenta?{' '}
                <Link to="/login" className="auth-link">
                  Volver a iniciar sesión
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
