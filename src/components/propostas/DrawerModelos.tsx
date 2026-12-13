import { useMemo, useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { ModeloTexto } from '../../types';
import { Button, Chip, Drawer, Select, Titulo, Typography } from '../ui';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  modelos: ModeloTexto[];
  /**
   * Onde o painel está sendo aberto. Filtra o que se OFERECE — no contrato não
   * faz sentido inserir um modelo marcado como "só proposta". O modo de
   * gerenciamento continua mostrando a biblioteca inteira: é a mesma biblioteca,
   * e escondê-la pela metade faria o mesmo modelo sumir conforme a tela.
   */
  escopo?: 'proposta' | 'contrato';
  /**
   * Devolve a seção/cláusula criada, ou null se a escrita falhou. O tipo é
   * `unknown` porque os dois lados criam coisas diferentes e este painel só
   * precisa saber se deu certo.
   */
  onInserir: (modelo: ModeloTexto) => Promise<unknown | null>;
}

const SEM_CATEGORIA = '__todas__';

/**
 * Escolher um modelo da biblioteca para COPIAR no documento. Editar o modelo
 * depois não mexe no que já foi inserido. Gerenciar a biblioteca mora em
 * Configurações › Modelos desde 07/dez/2026 (antes era um segundo modo daqui).
 */
export default function DrawerModelos({
  aberto,
  onFechar,
  modelos,
  escopo: escopoDaTela = 'proposta',
  onInserir,
}: Props) {
  const [categoria, setCategoria] = useState(SEM_CATEGORIA);
  const [inserindo, setInserindo] = useState<string | null>(null);

  /** As categorias que já existem — o vocabulário é do negócio, não do código. */
  const categorias = useMemo(
    () => [...new Set(modelos.map((m) => m.categoria))].sort((a, b) => a.localeCompare(b)),
    [modelos]
  );

  const ofereciveis = useMemo(
    () => modelos.filter((m) => m.escopo === escopoDaTela || m.escopo === 'ambos'),
    [modelos, escopoDaTela]
  );

  const visiveis = useMemo(() => {
    return ofereciveis
      .filter((m) => m.ativo)
      .filter((m) => categoria === SEM_CATEGORIA || m.categoria === categoria)
      .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.ordem - b.ordem);
  }, [ofereciveis, categoria]);

  const inserir = async (modelo: ModeloTexto) => {
    setInserindo(modelo.id);
    const criada = await onInserir(modelo);
    setInserindo(null);
    // Fecha ao inserir: o efeito é uma seção nova no painel atrás do painel, e
    // manter a biblioteca aberta esconderia justamente o resultado da ação.
    if (criada) onFechar();
  };

  return (
    <Drawer
      open={aberto}
      onClose={onFechar}
      size="xl"
      icon={<BookOpen size={14} />}
      title="Biblioteca de modelos"
      description={
        escopoDaTela === 'contrato'
            ? 'Escolha um texto para copiar neste contrato. Depois de inserido, ele é editável ali.'
            : 'Escolha um texto para copiar nesta proposta. Depois de inserido, ele é editável ali.'
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <a className="text-sm font-semibold text-blue-600 underline" href="/configuracoes?secao=modelos">
            Gerenciar modelos em Configurações
          </a>
          <Button variante="fantasma" onClick={onFechar}>
            Fechar
          </Button>
        </div>
      }
    >
      <div className="p-6 space-y-4">
        {categorias.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold">Tipo de obra</span>
            <Select
              value={categoria}
              aria-label="Filtrar modelos por tipo de obra"
              onChange={(e) => setCategoria(e.target.value)}
              largura="automatica"
            >
              <option value={SEM_CATEGORIA}>Todas</option>
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </label>
        )}

        {visiveis.length === 0 ? (
          <Typography type="body-sm" color="muted" className="py-4 text-center">
            {categoria === SEM_CATEGORIA
              ? 'A biblioteca está vazia. Crie o primeiro modelo em Configurações › Modelos.'
              : 'Nenhum modelo neste tipo de obra.'}
          </Typography>
        ) : (
          <ul className="space-y-2">
            {visiveis.map((modelo) => (
              <li
                key={modelo.id}
                className={`border rounded-xl p-3 space-y-1.5 ${
                  modelo.ativo ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Titulo papel="item" como="h3" className="flex items-center gap-1.5">
                      <span className="truncate">{modelo.titulo}</span>
                      {modelo.padrao && (
                        <Chip
                          tom="atencao"
                          title="Entra automaticamente em toda proposta nova"
                          className="shrink-0 px-2 py-0.5"
                        >
                          padrão
                        </Chip>
                      )}
                      {!modelo.ativo && (
                        <span className="text-xs text-slate-500 shrink-0">(aposentado)</span>
                      )}
                    </Titulo>
                    <Typography type="body-xs" color="muted" className="mt-0.5">
                      {modelo.categoria} · imprime {modelo.posicao} dos valores
                    </Typography>
                  </div>

                  <Button
                      tamanho="sm"
                      variante="secundario"
                      carregando={inserindo === modelo.id}
                      onClick={() => void inserir(modelo)}
                      className="shrink-0"
                    >
                      <Plus size={12} />
                      <span>Inserir</span>
                    </Button>
                </div>

                <Typography type="body-xs" color="muted" className="leading-relaxed line-clamp-3 whitespace-pre-line">
                  {modelo.corpo || 'Modelo sem texto.'}
                </Typography>
              </li>
            ))}
          </ul>
        )}

      </div>
    </Drawer>
  );
}
