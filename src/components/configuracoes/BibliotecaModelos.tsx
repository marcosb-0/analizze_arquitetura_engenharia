import { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Star } from 'lucide-react';
import { EscopoModelo, ModeloTexto, NovoModeloTexto, PosicaoSecao } from '../../types';
import { Button, Chip, IconButton, Input, Secao, Select, Textarea, Titulo, Typography } from '../ui';

interface Props {
  modelos: ModeloTexto[];
  onAddModelo: (novo: NovoModeloTexto) => Promise<ModeloTexto | null>;
  onUpdateModelo: (id: string, patch: Partial<NovoModeloTexto>) => Promise<boolean>;
  onAposentarModelo: (id: string, ativo: boolean) => Promise<boolean>;
}

const SEM_CATEGORIA = '__todas__';

/**
 * Configurações › Modelos: a biblioteca de textos da proposta e do contrato
 * (Fase 5, 07/dez/2026). Inserir continua no drawer de cada documento; editar
 * aqui não mexe em documento já escrito, porque inserir COPIA o texto.
 */
export default function BibliotecaModelos({ modelos, onAddModelo, onUpdateModelo, onAposentarModelo }: Props) {
  const [categoria, setCategoria] = useState(SEM_CATEGORIA);
  const [titulo, setTitulo] = useState('');
  const [corpo, setCorpo] = useState('');
  const [novaCategoria, setNovaCategoria] = useState('Geral');
  const [escopo, setEscopo] = useState<EscopoModelo>('proposta');
  const [posicao, setPosicao] = useState<PosicaoSecao>('antes');
  const [salvando, setSalvando] = useState(false);

  /** As categorias que já existem — o vocabulário é do negócio, não do código. */
  const categorias = useMemo(
    () => [...new Set(modelos.map((m) => m.categoria))].sort((a, b) => a.localeCompare(b)),
    [modelos]
  );

  const visiveis = useMemo(
    () =>
      modelos
        .filter((m) => categoria === SEM_CATEGORIA || m.categoria === categoria)
        .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.ordem - b.ordem),
    [modelos, categoria]
  );

  const salvarNovo = async () => {
    if (!titulo.trim()) return;
    setSalvando(true);
    const criado = await onAddModelo({
      titulo,
      corpo,
      categoria: novaCategoria,
      escopo,
      posicao,
      // Vai para o fim da lista: um modelo novo não se impõe à ordem já pensada.
      ordem: Math.max(0, ...modelos.map((m) => m.ordem)) + 10,
      // Nunca nasce padrão: entrar em TODA proposta tem de ser deliberado.
      padrao: false,
    });
    setSalvando(false);
    if (criado) {
      setTitulo('');
      setCorpo('');
    }
  };

  return (
    <Secao
      titulo={`Biblioteca de modelos · ${modelos.length}`}
      descricao="Os textos reutilizáveis da proposta e do contrato. Editar aqui não altera documento já escrito."
    >
      <div className="space-y-4">
        {categorias.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold">Tipo de obra</span>
            <Select value={categoria} aria-label="Filtrar modelos por tipo de obra" onChange={(e) => setCategoria(e.target.value)} largura="automatica">
              <option value={SEM_CATEGORIA}>Todas</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </label>
        )}

        {visiveis.length === 0 ? (
          <Typography type="body-sm" color="muted" className="py-4 text-center">
            {categoria === SEM_CATEGORIA ? 'A biblioteca está vazia. Crie o primeiro modelo abaixo.' : 'Nenhum modelo neste tipo de obra.'}
          </Typography>
        ) : (
          <ul className="space-y-2">
            {visiveis.map((modelo) => (
              <li
                key={modelo.id}
                className={`border rounded-xl p-3 space-y-1.5 ${modelo.ativo ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Titulo papel="item" como="h3" className="flex items-center gap-1.5">
                      <span className="truncate">{modelo.titulo}</span>
                      {modelo.padrao && (
                        <Chip tom="atencao" title="Entra automaticamente em toda proposta nova" className="shrink-0 px-2 py-0.5">padrão</Chip>
                      )}
                      {!modelo.ativo && <span className="text-xs text-slate-500 shrink-0">(aposentado)</span>}
                    </Titulo>
                    <Typography type="body-xs" color="muted" className="mt-0.5">
                      {modelo.categoria} · imprime {modelo.posicao} dos valores
                    </Typography>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton
                      rotulo={modelo.padrao ? `Deixar de usar "${modelo.titulo}" em toda proposta nova` : `Usar "${modelo.titulo}" em toda proposta nova`}
                      tom={modelo.padrao ? 'acao' : 'neutro'}
                      onClick={() => void onUpdateModelo(modelo.id, { padrao: !modelo.padrao })}
                    >
                      <Star size={14} />
                    </IconButton>
                    <IconButton
                      rotulo={modelo.ativo ? `Aposentar o modelo "${modelo.titulo}"` : `Reativar o modelo "${modelo.titulo}"`}
                      tom={modelo.ativo ? 'perigo' : 'acao'}
                      onClick={() => void onAposentarModelo(modelo.id, !modelo.ativo)}
                    >
                      {modelo.ativo ? <RotateCcw size={14} /> : <Check size={14} />}
                    </IconButton>
                  </div>
                </div>
                <Textarea
                  rows={3}
                  value={modelo.corpo}
                  aria-label={`Texto do modelo "${modelo.titulo}"`}
                  onChange={(e) => void onUpdateModelo(modelo.id, { corpo: e.target.value })}
                  fundo="suave"
                  className="leading-relaxed"
                />
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-slate-200 pt-4 space-y-2">
          <Titulo papel="rotulo" como="h3" color="muted">Novo modelo</Titulo>
          <Input value={titulo} placeholder="Título — ex: Exclusões, Metodologia executiva" aria-label="Título do novo modelo" onChange={(e) => setTitulo(e.target.value)} />
          <Textarea
            rows={4}
            value={corpo}
            placeholder="Texto do modelo. Cada linha vira um marcador na impressão; um parágrafo único sai corrido."
            aria-label="Texto do novo modelo"
            onChange={(e) => setCorpo(e.target.value)}
            className="leading-relaxed"
          />
          <div className="flex flex-wrap items-end gap-2">
            <Input
              value={novaCategoria}
              aria-label="Tipo de obra do novo modelo"
              placeholder="Tipo de obra"
              onChange={(e) => setNovaCategoria(e.target.value)}
              largura="automatica"
              list="modelo-categorias"
            />
            <datalist id="modelo-categorias">
              {categorias.map((c) => <option key={c} value={c} />)}
            </datalist>
            <Select value={escopo} aria-label="Onde o modelo pode ser usado" onChange={(e) => setEscopo(e.target.value as EscopoModelo)} largura="automatica">
              <option value="proposta">só proposta</option>
              <option value="contrato">só contrato</option>
              <option value="ambos">proposta e contrato</option>
            </Select>
            {/* `posicao` só existe na proposta: o contrato numera as cláusulas de forma corrida. */}
            {escopo !== 'contrato' && (
              <Select value={posicao} aria-label="Onde o modelo entra no documento" onChange={(e) => setPosicao(e.target.value as PosicaoSecao)} largura="automatica">
                <option value="antes">antes dos valores</option>
                <option value="depois">depois dos valores</option>
              </Select>
            )}
            <Button onClick={() => void salvarNovo()} disabled={!titulo.trim()} carregando={salvando}>
              <Plus size={14} />
              <span>Salvar modelo</span>
            </Button>
          </div>
        </div>
      </div>
    </Secao>
  );
}
