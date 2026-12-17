import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { IconButton, Input, Typography } from '../ui';
import { useFeedback } from '../FeedbackContext';

export interface ItemCadastro {
  id: string;
  nome: string;
  /** Antes do nome (a bolinha de cor da categoria). */
  marcador?: React.ReactNode;
}

interface Props {
  itens: ItemCadastro[];
  /** "grupo", "categoria": entra nos rótulos e na confirmação. */
  oQue: string;
  vazio: string;
  /** Resolve `true` quando gravou; a falha já foi explicada por quem chamou. */
  onRenomear: (id: string, nome: string) => Promise<boolean>;
  onExcluir: (id: string) => Promise<boolean>;
}

/** Lista de cadastro simples: renomear na linha e excluir com confirmação. */
export default function ListaCadastro({ itens, oQue, vazio, onRenomear, onExcluir }: Props) {
  const { confirm } = useFeedback();
  const [editando, setEditando] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const lista = useRef<HTMLUListElement>(null);
  const voltarPara = useRef<string | null>(null);

  // O formulário de edição some ao salvar/cancelar e o foco cairia no body — dentro de um
  // diálogo isso desliga o Esc. Devolve o foco ao botão de renomear da mesma linha.
  useEffect(() => {
    if (editando !== null || !voltarPara.current) return;
    lista.current?.querySelector<HTMLElement>(`li[data-item-id="${CSS.escape(voltarPara.current)}"] button`)?.focus();
    voltarPara.current = null;
  }, [editando]);

  const salvar = async (e: React.FormEvent, item: ItemCadastro) => {
    e.preventDefault();
    voltarPara.current = item.id;
    if (!nome.trim() || nome.trim() === item.nome) { setEditando(null); return; }
    setOcupado(true);
    const ok = await onRenomear(item.id, nome);
    setOcupado(false);
    if (ok) setEditando(null);
  };

  if (itens.length === 0) {
    return <Typography type="body-sm" color="muted" className="py-3">{vazio}</Typography>;
  }

  return (
    <ul ref={lista} className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
      {itens.map((item) => (
        <li key={item.id} data-item-id={item.id} className="flex items-center gap-2 px-3 py-2 min-h-12">
          {item.marcador}
          {editando === item.id ? (
            <form className="flex flex-1 items-center gap-1" onSubmit={(e) => void salvar(e, item)}>
              <Input autoFocus aria-label={`Novo nome do ${oQue} "${item.nome}"`} value={nome} disabled={ocupado} onChange={(e) => setNome(e.target.value)} />
              <IconButton type="submit" rotulo="Salvar o nome" tom="acao" disabled={ocupado}><Check size={14} /></IconButton>
              <IconButton rotulo="Cancelar" disabled={ocupado} onClick={() => { voltarPara.current = item.id; setEditando(null); }}><X size={14} /></IconButton>
            </form>
          ) : (
            <>
              <span className="flex-1 min-w-0 truncate text-sm text-slate-800">{item.nome}</span>
              <IconButton rotulo={`Renomear o ${oQue} "${item.nome}"`} onClick={() => { setEditando(item.id); setNome(item.nome); }}>
                <Pencil size={14} />
              </IconButton>
              <IconButton
                rotulo={`Excluir o ${oQue} "${item.nome}"`}
                tom="perigo"
                onClick={() =>
                  confirm({
                    title: `Excluir o ${oQue} "${item.nome}"?`,
                    message: `Só é possível excluir um ${oQue} que não está em uso.`,
                    onConfirm: async () => { await onExcluir(item.id); },
                  })
                }
              >
                <Trash2 size={14} />
              </IconButton>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
