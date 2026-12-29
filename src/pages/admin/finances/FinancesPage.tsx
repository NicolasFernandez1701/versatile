import { useState } from 'react';
import { Wallet, Plus, Activity, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useFinancesData } from '@/core/hooks/admin/useFinancesData';
import { formatCurrency } from '@/core/utils/formatCurrency';
import type { PaymentEntity } from '@/core/types/finances.types';
import { RecordPaymentModal } from './components/RecordPaymentModal';
import { DropinSaleModal } from './components/DropinSaleModal';
import { usePaymentHistory } from '@/core/hooks/admin/usePaymentHistory';
import { DataTable, type Column, Button, Loader, Select, Input } from '@/ui';
import './finances.css';

export function FinancesPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDropinModalOpen, setIsDropinModalOpen] = useState(false);

  // Tabs State
  const [activeTab, setActiveTab] = useState<'resumen' | 'historial'>('resumen');

  const { payments, balance, loading, fetchPayments, fetchBalance } = useFinancesData();

  // Logic delegated to Custom Hook
  const {
    searchTerm,
    setSearchTerm,
    methodFilter,
    setMethodFilter,
    currentPage,
    setCurrentPage,
    paginatedPayments,
    filteredPayments,
    totalPages
  } = usePaymentHistory(payments);

  const handlePaymentSuccess = async () => {
    setIsModalOpen(false);
    await Promise.all([fetchPayments(), fetchBalance()]);
  };

  const columns: Column<PaymentEntity>[] = [
    {
      key: 'date',
      header: 'Fecha',
      render: (p) => new Date(p.payment_date).toLocaleDateString()
    },
    {
      key: 'student',
      header: 'Alumno',
      render: (p) => (
        <div className="cell-flex">
          <Wallet size={16} className="text-primary" />
          <strong>{p.profiles?.full_name || 'Desconocido'}</strong>
        </div>
      )
    },
    {
      key: 'amount',
      header: 'Monto (Neto)',
      render: (p) => (
        <span className="text-primary finances-amount-neto">
          {formatCurrency(p.amount)}
        </span>
      )
    },
    {
      key: 'method',
      header: 'Método',
      render: (p) => <span className="finances-method">{p.payment_method}</span>
    },
    {
      key: 'details',
      header: 'Detalles',
      render: (p) => p.plan_details
    },
    {
      key: 'audit',
      header: 'Auditoría (Mora/Promo)',
      render: (p) => (
        <ul className="activity-list">
          {p.late_fee_applied && (
            <li className="text-danger">Mora aplicada (+{formatCurrency(p.surcharge_applied)})</li>
          )}
          {p.discount_applied > 0 && (
            <li className="text-success">Descuento aplicado (-{formatCurrency(p.discount_applied)})</li>
          )}
          {p.original_amount !== p.amount && !p.late_fee_applied && p.discount_applied === 0 && (
            <li className="finances-adjust-row">
              <span>
                {`Original ${formatCurrency(p.original_amount).replace(/\s/g, '')} → Cobrado ${formatCurrency(p.amount).replace(/\s/g, '')}`}
              </span>
              <span className="finances-adjust-badge">ajuste manual</span>
            </li>
          )}
        </ul>
      )
    }
  ];

  const planNames = balance ? Object.keys(balance.annualByPlan).sort() : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Finanzas</h1>
          <p>Registro histórico de pagos y reportes financieros.</p>
        </div>
        <div className="finances-header-actions">
          <Button variant="secondary" onClick={() => setIsDropinModalOpen(true)}>
            <Plus size={20} />
            <span>Registrar clase suelta</span>
          </Button>
          <Button variant="primary" onClick={() => setIsModalOpen(true)}>
            <Plus size={20} />
            <span>Registrar Cobro</span>
          </Button>
        </div>
      </div>

      {loading || !balance ? (
        <div className="finances-loader">
          <Loader text="Cargando datos financieros..." />
        </div>
      ) : (
        <>
          <div className="finances-tabs">
            <button
              onClick={() => setActiveTab('resumen')}
              className={`finances-tab ${activeTab === 'resumen' ? 'finances-tab--active' : ''}`}
            >
              Resumen por Plan
            </button>
            <button
              onClick={() => setActiveTab('historial')}
              className={`finances-tab ${activeTab === 'historial' ? 'finances-tab--active' : ''}`}
            >
              Historial de Pagos
            </button>
          </div>

          {activeTab === 'resumen' && (
            <div className="dashboard-section finances-section">
              <h2 className="section-title">Desglose financiero por plan</h2>
              <div className="table-container finances-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th className="finances-th-num">Recaudación Mensual</th>
                      <th className="finances-th-num">Recaudación Anual</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planNames.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="empty-state-cell">
                          No hay cobros registrados en el año.
                        </td>
                      </tr>
                    ) : (
                      planNames.map((planName) => (
                        <tr key={planName}>
                          <td>
                            <div className="cell-flex">
                              <Activity size={16} className="text-primary" />
                              <strong>{planName}</strong>
                            </div>
                          </td>
                          <td data-label="Mensual" className="finances-amount-success">
                            {formatCurrency(balance.monthlyByPlan[planName] || 0)}
                          </td>
                          <td data-label="Anual" className="finances-amount-primary">
                            {formatCurrency(balance.annualByPlan[planName])}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'historial' && (
            <div className="finances-history-column">
              <div className="finances-filters-row">
                <div className="finances-filters-group">
                  <div className="finances-filter-input">
                    <Input
                      type="text"
                      icon={<Search size={16} />}
                      placeholder="Buscar alumno o plan..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <div className="finances-filter-select">
                    <Select
                      options={[
                        { value: 'all', label: 'Todos los métodos' },
                        { value: 'transferencia', label: 'Transferencias' },
                        { value: 'efectivo', label: 'Efectivo' }
                      ]}
                      value={methodFilter}
                      onChange={(e) => setMethodFilter(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <DataTable
                columns={columns}
                data={paginatedPayments}
                loading={loading}
                keyExtractor={(p) => p.id}
                emptyMessage={
                  searchTerm || methodFilter !== 'all'
                    ? 'No se encontraron pagos con esos filtros.'
                    : 'No hay pagos registrados.'
                }
              />

              {filteredPayments.length > 0 && (
                <div className="finances-pagination">
                  <Button
                    variant="secondary"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft size={16} /> Anterior
                  </Button>
                  <span className="text-secondary finances-page-label">
                    Página {currentPage} de {totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Siguiente <ChevronRight size={16} />
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <RecordPaymentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={handlePaymentSuccess}
      />

      <DropinSaleModal
        isOpen={isDropinModalOpen}
        onClose={() => setIsDropinModalOpen(false)}
        onSuccess={handlePaymentSuccess}
      />
    </div>
  );
}
