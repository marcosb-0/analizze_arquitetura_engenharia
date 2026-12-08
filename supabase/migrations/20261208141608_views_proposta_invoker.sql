-- `v_propostas` e `v_itens_proposta` eram as duas únicas views sem
-- security_invoker: rodavam como o dono (postgres, que ignora RLS) e tinham
-- grant de SELECT para anon. Resultado medido em 08/dez/2026: com a chave
-- pública, anônimo lia as 5 propostas e os 45 itens com custo; financeiro e
-- campo também liam tudo, embora a aba Propostas seja só de admin e gestão.
-- Com invoker, cada papel enxerga pela RLS de `propostas`/`itens_proposta`.
alter view public.v_propostas set (security_invoker = true);
alter view public.v_itens_proposta set (security_invoker = true);
revoke all on public.v_propostas, public.v_itens_proposta from anon;
