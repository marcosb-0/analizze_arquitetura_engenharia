import { useState } from 'react';
import type { Proposta } from '../../types';
import { calcularBdi, type ComposicaoBdi } from '../../lib/bdi';
import { useEmpresaConfigDados } from '../../contexts/DadosContext';
import { CamadasBdi, composicaoDe, rascunhoDe } from './CamadasBdi';
import { Button, Modal, ModalForm } from '../ui';

/**
 * "Compor" o BDI da proposta. Abre com as camadas da proposta ou, se ela
 * ainda não tem, com o padrão da empresa. Quem deriva o percentual gravado é o
 * banco (`trg_proposta_bdi_composicao`); o daqui é só a prévia.
 */
export default function ModalCamadasBdi({ aberto, onFechar, ...resto }: {
  aberto: boolean;
  onFechar: () => void;
  proposta: Proposta;
  onUpdateBdi: (id: string, bdi: number, composicao?: ComposicaoBdi | null) => Promise<void>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={aberto} onClose={onFechar} title="Compor o BDI" size="xl" bloqueado={salvando}>
      <Formulario {...resto} onFechar={onFechar} salvando={salvando} setSalvando={setSalvando} />
    </Modal>
  );
}

function Formulario({ proposta, onUpdateBdi, onFechar, salvando, setSalvando }: {
  proposta: Proposta;
  onUpdateBdi: (id: string, bdi: number, composicao?: ComposicaoBdi | null) => Promise<void>;
  onFechar: () => void;
  salvando: boolean;
  setSalvando: (v: boolean) => void;
}) {
  const { empresa } = useEmpresaConfigDados();
  const [rascunho, setRascunho] = useState(() => rascunhoDe(proposta.bdiComposicao ?? empresa?.bdiPadrao));
  const composicao = composicaoDe(rascunho);
  const bdi = calcularBdi(composicao);

  const gravar = async (percentual: number, comp: ComposicaoBdi | null) => {
    setSalvando(true);
    await onUpdateBdi(proposta.id, percentual, comp);
    setSalvando(false);
    onFechar();
  };

  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); if (bdi !== null) void gravar(bdi, composicao); }}
      footer={(
        <>
          {proposta.bdiComposicao && (
            // Mantém o percentual atual, agora digitável no painel de totais.
            <Button variante="fantasma" disabled={salvando} onClick={() => void gravar(proposta.bdiPercentual, null)} className="mr-auto">
              Usar percentual direto
            </Button>
          )}
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="submit" carregando={salvando} disabled={bdi === null}>Aplicar</Button>
        </>
      )}
    >
      <CamadasBdi prefixo="bdi-proposta" rascunho={rascunho} onChange={setRascunho} desabilitado={salvando} />
    </ModalForm>
  );
}
