-- Configurações › Estrutura (plano-abertura-obra.md, Fase 5): excluir grupo do catálogo.
-- Policy e não RPC: o FK `catalogo_insumos.grupo_id` é `on delete restrict`, então
-- grupo em uso já é recusado pelo banco (23503) — não há caso que a policy deixe passar calado.
create policy catalogo_grupos_excluir on public.catalogo_grupos
  for delete
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao'));

-- A tabela nasceu sem o privilégio de DELETE: sem ele a policy nem é consultada (42501).
grant delete on public.catalogo_grupos to authenticated;
