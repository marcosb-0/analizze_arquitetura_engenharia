import { useState } from 'react';
import type { EmpresaConfig } from '../../types';
import { erroComposicaoBdi } from '../../lib/bdi';
import { useFeedback } from '../FeedbackContext';
import { CamadasBdi, composicaoDe, rascunhoDe } from '../propostas/CamadasBdi';
import { Aviso, Button, Secao } from '../ui';

/**
 * Configurações › Preço: o BDI padrão da empresa. A proposta nova nasce com uma
 * cópia destas camadas; mudar o padrão não mexe em proposta que já existe.
 */
export default function BdiPadrao({ empresa, onSave }: {
  empresa: EmpresaConfig | null;
  onSave: (config: Omit<EmpresaConfig, 'id' | 'logoUrl'>) => Promise<EmpresaConfig | null>;
}) {
  const { toast } = useFeedback();
  const [rascunho, setRascunho] = useState(() => rascunhoDe(empresa?.bdiPadrao));
  const [salvando, setSalvando] = useState(false);
  const composicao = composicaoDe(rascunho);
  const invalido = !!erroComposicaoBdi(composicao);

  const gravar = async (bdiPadrao: EmpresaConfig['bdiPadrao']) => {
    if (!empresa) return;
    setSalvando(true);
    // O upsert manda a linha inteira: o resto volta exatamente como veio.
    const { id: _id, logoUrl: _logoUrl, ...resto } = empresa;
    const salva = await onSave({ ...resto, bdiPadrao });
    setSalvando(false);
    if (!salva) return;
    setRascunho(rascunhoDe(salva.bdiPadrao));
    toast.success(bdiPadrao ? 'BDI padrão salvo.' : 'BDI padrão removido.');
  };

  return (
    <Secao
      titulo="BDI padrão"
      descricao="Camadas do BDI pela fórmula do TCU. A proposta nova nasce com elas e pode ajustá-las. A administração local não entra aqui: ela é item do orçamento."
    >
      {!empresa?.bdiPadrao && (
        <Aviso tom="atencao" className="mb-4">
          Ainda não há BDI padrão salvo: a proposta nova nasce com BDI 0% e cada uma precisa ser ajustada à mão.
          Salvar aqui vale só para as próximas propostas; as que já existem não mudam.
        </Aviso>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (!invalido) void gravar(composicao); }}
      >
        <CamadasBdi prefixo="bdi-padrao" rascunho={rascunho} onChange={setRascunho} desabilitado={salvando || !empresa} />
        <div className="flex justify-end gap-2">
          {empresa?.bdiPadrao && (
            <Button variante="fantasma" disabled={salvando} onClick={() => void gravar(null)}>
              Remover padrão
            </Button>
          )}
          <Button type="submit" carregando={salvando} disabled={invalido || !empresa}>Salvar</Button>
        </div>
      </form>
    </Secao>
  );
}
