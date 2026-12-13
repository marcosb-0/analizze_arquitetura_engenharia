import { Cliente, ComponenteItemProposta, EmpresaConfig, FolhaComposicao, ItemProposta, Proposta, SecaoProposta } from '../types';
import { TotaisDocumento } from './documentoProposta';

/**
 * O papel da proposta congelado no link público de aceite (§7.2). Leva SÓ o
 * que a folha imprime: custo, preço base, ajuste, fornecedor e observação
 * interna ficam de fora. Com o BDI embutido no papel, os preços já vão com o
 * BDI e o percentual vai zerado, para o JSON não revelar a margem que o papel
 * esconde. Os totais vão prontos: o cliente vê os mesmos centavos da prévia.
 */
export interface DocumentoCongelado {
  proposta: Proposta;
  itens: ItemProposta[];
  secoes: SecaoProposta[];
  cliente?: Cliente;
  timbre: EmpresaConfig;
  componentesAtuais: ComponenteItemProposta[];
  folhasAtuais: FolhaComposicao[];
  totais: TotaisDocumento;
  /** Dia em que o link nasceu: é a "Emissão" do papel aceito, não o dia em que o cliente abriu. */
  emitidoEm: string;
}

/** Os pesos são custo por natureza (R$); o papel só precisa da proporção. */
const fracoes = (p: ItemProposta['pesos']): ItemProposta['pesos'] => {
  const soma = p.maoDeObra + p.material + p.terceirizado + p.outros;
  if (!(soma > 0)) return { maoDeObra: 0, material: 0, terceirizado: 0, outros: 0 };
  const f = (n: number) => Math.round((n / soma) * 1e6) / 1e6;
  return { maoDeObra: f(p.maoDeObra), material: f(p.material), terceirizado: f(p.terceirizado), outros: f(p.outros) };
};

export function congelarDocumento(d: Omit<DocumentoCongelado, 'emitidoEm'>, emitidoEm: string): DocumentoCongelado {
  const { totais } = d;
  const precoFinal = new Map(totais.linhas.map((l) => [l.item.id, l.precoUnitario]));
  const limparItem = (i: ItemProposta): ItemProposta => ({
    id: i.id,
    propostaId: '',
    catalogoInsumoId: i.catalogoInsumoId,
    descricao: i.descricao,
    unidade: i.unidade,
    categoria: i.categoria,
    quantidade: i.quantidade,
    precoUnitarioBase: 0,
    ajuste: { tipo: 'Nenhum', valor: 0 },
    precoUnitario: precoFinal.get(i.id) ?? 0,
    ordem: i.ordem,
    qtdComponentes: i.qtdComponentes,
    linhasAjustadas: 0,
    pesos: fracoes(i.pesos),
  });
  const p = d.proposta;
  const embutido = totais.bdiEmbutido;
  return {
    proposta: {
      id: p.id,
      numero: p.numero,
      descricao: p.descricao,
      apresentacao: p.apresentacao,
      modalidade: p.modalidade,
      enderecoObra: p.enderecoObra,
      prazoExecucaoDias: p.prazoExecucaoDias,
      dataValidade: p.dataValidade,
      valorEstimado: p.valorEstimado,
      bdiVisivelPdf: p.bdiVisivelPdf,
      bdiPercentual: embutido ? 0 : p.bdiPercentual,
      valorItens: embutido ? totais.total : p.valorItens,
      valorCalculado: totais.total,
    } as Proposta,
    itens: d.itens.map(limparItem),
    secoes: d.secoes.map((s) => ({ id: s.id, propostaId: '', titulo: s.titulo, corpo: s.corpo, posicao: s.posicao, ordem: s.ordem })),
    cliente: d.cliente && ({ nome: d.cliente.nome, cpfCnpj: d.cliente.cpfCnpj, responsavel: d.cliente.responsavel, endereco: d.cliente.endereco } as Cliente),
    timbre: {
      razaoSocial: d.timbre.razaoSocial, cnpj: d.timbre.cnpj, crea: d.timbre.crea, endereco: d.timbre.endereco,
      telefone: d.timbre.telefone, email: d.timbre.email, site: d.timbre.site,
      responsavelTecnico: d.timbre.responsavelTecnico, logoUrl: d.timbre.logoUrl,
    } as EmpresaConfig,
    componentesAtuais: d.componentesAtuais.map((c) => ({
      id: c.id, itemPropostaId: c.itemPropostaId, catalogoInsumoId: c.catalogoInsumoId, descricao: c.descricao,
      unidade: c.unidade, categoria: c.categoria, coeficiente: c.coeficiente, precoUnitario: 0, custo: 0, ordem: c.ordem,
    })),
    folhasAtuais: d.folhasAtuais.map((f) => ({
      raizId: f.raizId, insumoId: f.insumoId, descricao: f.descricao, unidade: f.unidade,
      categoria: f.categoria, coeficiente: f.coeficiente, precoUnitario: 0,
    })),
    totais: {
      ...totais,
      subtotal: embutido ? totais.total : totais.subtotal,
      bdiValor: embutido ? 0 : totais.bdiValor,
      linhas: totais.linhas.map((l) => ({ ...l, item: limparItem(l.item) })),
    },
    emitidoEm,
  };
}
