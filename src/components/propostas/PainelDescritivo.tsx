import { useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, FileText, Lock, Plus, Trash2 } from 'lucide-react';
import { ModeloTexto, PosicaoSecao, SecaoProposta } from '../../types';
import { useCampoAutoSalvo } from '../../hooks/useCampoAutoSalvo';
import { Button, Card, Chip, Field, IconButton, Input, Secao, Select, Textarea, Typography } from '../ui';
import DrawerModelos from './DrawerModelos';

interface Props {
  propostaId: string;
  secoes: SecaoProposta[];
  modelos: ModeloTexto[];
  carregando: boolean;
  bloqueado: boolean;
  motivoBloqueio?: string;
  onAdd: (propostaId: string, titulo: string, posicao: PosicaoSecao, corpo?: string) => Promise<SecaoProposta | null>;
  onInserirModelo: (propostaId: string, modelo: ModeloTexto) => Promise<SecaoProposta | null>;
  onUpdate: (
    id: string,
    patch: Partial<Pick<SecaoProposta, 'titulo' | 'corpo' | 'posicao'>>
  ) => Promise<boolean>;
  onRemove: (id: string) => Promise<void>;
  onReordenar: (id: string, direcao: -1 | 1) => Promise<void>;
  onAddModelo: Parameters<typeof DrawerModelos>[0]['onAddModelo'];
  onUpdateModelo: Parameters<typeof DrawerModelos>[0]['onUpdateModelo'];
  onAposentarModelo: Parameters<typeof DrawerModelos>[0]['onAposentarModelo'];
}

/**
 * O descritivo técnico da proposta.
 *
 * Fica entre o orçamento e o botão de imprimir porque essa é a ordem em que o
 * documento se monta: os números, depois o texto que os explica, depois a
 * emissão. Antes deste painel o texto vinha de duas colunas globais da empresa
 * e toda proposta saía dizendo a mesma coisa sobre obras diferentes.
 */
export default function PainelDescritivo({
  propostaId,
  secoes,
  modelos,
  carregando,
  bloqueado,
  motivoBloqueio,
  onAdd,
  onInserirModelo,
  onUpdate,
  onRemove,
  onReordenar,
  onAddModelo,
  onUpdateModelo,
  onAposentarModelo,
}: Props) {
  const [tituloNovo, setTituloNovo] = useState('');
  const [posicaoNova, setPosicaoNova] = useState<PosicaoSecao>('antes');
  const [biblioteca, setBiblioteca] = useState(false);

  const ordenadas = [...secoes].sort(
    (a, b) => a.posicao.localeCompare(b.posicao) || a.ordem - b.ordem
  );
  const semTexto = secoes.filter((s) => s.corpo.trim() === '').length;

  const adicionar = async () => {
    const titulo = tituloNovo.trim();
    if (!titulo) return;
    const criada = await onAdd(propostaId, titulo, posicaoNova);
    if (criada) setTituloNovo('');
  };

  return (
    // Seção aberta, como na Gestão financeira: o título agrupa e cada seção do
    // texto é um `Card` — antes era um card cinza dentro de outro card.
    <Secao
      id="proposta-descritivo"
      icone={<FileText size={16} />}
      titulo="Descritivo técnico"
      descricao={
          bloqueado
            ? motivoBloqueio
            : 'O que o documento diz sobre ESTA obra: escopo, premissas, exclusões, garantia.'
        }
      acoes={
          !bloqueado && (
            <Button variante="secundario" onClick={() => setBiblioteca(true)}>
              <BookOpen size={14} />
              <span>Inserir modelo</span>
            </Button>
          )
        }
    >
      {carregando ? (
        <Typography type="body-xs" color="muted" className="py-3">Carregando o descritivo…</Typography>
      ) : (
        <div className="space-y-3">
          {ordenadas.length === 0 ? (
            /* Não usa EstadoDaLista: não há filtro nesta tela, então os três
               estados dele viram um só — e o caminho de saída é o formulário
               logo abaixo, que já está visível. */
            <div className="py-4 text-center space-y-1">
              <Typography type="body-sm" weight="semibold">
                Esta proposta ainda não tem descritivo.
              </Typography>
              <Typography type="body-xs" color="muted" className="max-w-md mx-auto leading-relaxed">
                Sem ele o cliente recebe só a tabela de preços. Comece por um modelo da biblioteca ou
                escreva a primeira seção abaixo.
              </Typography>
            </div>
          ) : (
            <div className="space-y-3">
              {ordenadas.map((secao, i) => {
                const bloco = ordenadas.filter((s) => s.posicao === secao.posicao);
                const iNoBloco = bloco.findIndex((s) => s.id === secao.id);
                return (
                  <Card key={secao.id} className="space-y-3">
                    <div className="flex items-start gap-2">
                      <CampoTitulo
                        secao={secao}
                        indice={i}
                        bloqueado={bloqueado}
                        onUpdate={onUpdate}
                      />
                      {!bloqueado && (
                        <div className="flex items-center gap-1 shrink-0">
                          <IconButton
                            rotulo={`Mover "${secao.titulo}" para cima`}
                            disabled={iNoBloco === 0}
                            onClick={() => void onReordenar(secao.id, -1)}
                          >
                            <ArrowUp size={14} />
                          </IconButton>
                          <IconButton
                            rotulo={`Mover "${secao.titulo}" para baixo`}
                            disabled={iNoBloco === bloco.length - 1}
                            onClick={() => void onReordenar(secao.id, 1)}
                          >
                            <ArrowDown size={14} />
                          </IconButton>
                          <IconButton
                            rotulo={`Remover a seção "${secao.titulo}"`}
                            tom="perigo"
                            onClick={() => {
                              if (confirm(`Remover a seção "${secao.titulo}" desta proposta?`)) {
                                void onRemove(secao.id);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      )}
                    </div>

                    <CampoCorpo secao={secao} bloqueado={bloqueado} onUpdate={onUpdate} />

                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2">
                        <Typography type="body-xs" color="muted" render={(props) => <span {...props} />}>Imprimir</Typography>
                        <Select
                          value={secao.posicao}
                          disabled={bloqueado}
                          aria-label={`Posição da seção "${secao.titulo}" no documento`}
                          onChange={(e) =>
                            void onUpdate(secao.id, { posicao: e.target.value as PosicaoSecao })
                          }
                          largura="automatica"
                        >
                          <option value="antes">antes dos valores</option>
                          <option value="depois">depois dos valores</option>
                        </Select>
                      </label>
                      {secao.corpo.trim() === '' && (
                        <Chip tom="atencao">Sem texto — não sai no documento</Chip>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {bloqueado ? (
            <Typography type="body-xs" color="muted" className="flex items-center gap-1.5 pt-1">
              <Lock size={12} className="shrink-0" />
              <span>{motivoBloqueio}</span>
            </Typography>
          ) : (
            <Card className="flex items-end gap-2">
              <Field label="Nova seção" id="nova-secao-titulo" className="flex-1">
                {(campo) => <Input
                  {...campo}
                  value={tituloNovo}
                  placeholder="Ex: Premissas, Exclusões, Metodologia executiva"
                  onChange={(e) => setTituloNovo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void adicionar();
                    }
                  }}
                />}
              </Field>
              <Select
                value={posicaoNova}
                aria-label="Onde a nova seção entra no documento"
                onChange={(e) => setPosicaoNova(e.target.value as PosicaoSecao)}
                largura="automatica" className="shrink-0"
              >
                <option value="antes">antes dos valores</option>
                <option value="depois">depois dos valores</option>
              </Select>
              <Button onClick={() => void adicionar()} disabled={!tituloNovo.trim()} className="shrink-0">
                <Plus size={14} />
                <span>Adicionar</span>
              </Button>
            </Card>
          )}

          {semTexto > 0 && !bloqueado && (
            <Typography type="body-xs" color="muted">
              {semTexto === 1
                ? '1 seção está sem texto e não será impressa.'
                : `${semTexto} seções estão sem texto e não serão impressas.`}
            </Typography>
          )}
        </div>
      )}

      <DrawerModelos
        aberto={biblioteca}
        onFechar={() => setBiblioteca(false)}
        modelos={modelos}
        onInserir={(modelo) => onInserirModelo(propostaId, modelo)}
        onAddModelo={onAddModelo}
        onUpdateModelo={onUpdateModelo}
        onAposentarModelo={onAposentarModelo}
      />
    </Secao>
  );
}

/**
 * Título e texto da seção — os dois campos que gravam sozinhos.
 *
 * Eles são componentes próprios, e não JSX inline, porque `useCampoAutoSalvo` é
 * um hook e a lista de seções é um `map`: um hook por seção só existe se cada
 * seção for um componente. O `key={secao.id}` da linha acima é o que garante
 * que trocar de proposta não leve o texto de uma para a outra.
 */
function CampoTitulo({
  secao,
  indice,
  bloqueado,
  onUpdate,
}: {
  secao: SecaoProposta;
  indice: number;
  bloqueado: boolean;
  onUpdate: Props['onUpdate'];
}) {
  const campo = useCampoAutoSalvo({
    valor: secao.titulo,
    aoSalvar: (titulo) => onUpdate(secao.id, { titulo }),
  });

  return (
    <Input
      {...campo}
      aria-label={`Título da seção ${indice + 1}`}
      disabled={bloqueado}
      className="flex-1 font-semibold"
    />
  );
}

function CampoCorpo({
  secao,
  bloqueado,
  onUpdate,
}: {
  secao: SecaoProposta;
  bloqueado: boolean;
  onUpdate: Props['onUpdate'];
}) {
  const campo = useCampoAutoSalvo({
    valor: secao.corpo,
    aoSalvar: (corpo) => onUpdate(secao.id, { corpo }),
  });

  return (
    <Textarea
      {...campo}
      rows={4}
      disabled={bloqueado}
      aria-label={`Texto da seção "${secao.titulo}"`}
      placeholder="Escreva aqui o texto desta seção. Cada linha vira um marcador; um parágrafo único sai como texto corrido."
      className="leading-relaxed"
    />
  );
}
