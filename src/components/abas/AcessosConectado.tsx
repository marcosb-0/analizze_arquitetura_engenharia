import { lazy } from 'react';
import RequireRole from '../RequireRole';
import { useAcessosDados, useFuncionariosDados } from '../../contexts/DadosContext';

const AcessosTab = lazy(() => import('../AcessosTab'));

export default function AcessosConectado({ embutido = false }: { embutido?: boolean }) {
  return (
    <RequireRole allow={['admin']}>
      <AcessosInterno embutido={embutido} />
    </RequireRole>
  );
}

function AcessosInterno({ embutido }: { embutido: boolean }) {
  const { acessos, loading, handleUpdateRole, handleToggleActive, handleUpdateFuncionarioLink } =
    useAcessosDados();
  const { funcionarios } = useFuncionariosDados();

  return (
    <AcessosTab
      acessos={acessos}
      funcionarios={funcionarios}
      loading={loading}
      onUpdateRole={handleUpdateRole}
      onToggleActive={handleToggleActive}
      onUpdateFuncionarioLink={handleUpdateFuncionarioLink}
      embutido={embutido}
    />
  );
}
