# Project memory

## Product intent & audience

- Multi-tenant SaaS de gestão financeira e demonstrações de fluxo de caixa para empresas angolanas
- Baseado no PGC Angola (Decreto n.º 82/2001)
- Entregas principais: DFC pelo método direto, formatação em Kwanza, controlo de acesso por papéis, registos de auditoria
- Público: PMEs angolanas; papéis incluem Responsável e Contabilista (vários contabilistas por empresa, todos com permissões de gestão)
- Painel Super Admin SaaS (gestão de todas as empresas, aprovação de subscrições) adiado para fase seguinte

## Brand personality & voice

- Profissional, financeiro, orientado à conformidade; enfatiza confiança e aderência regulatória
- Português (variante angolana) como idioma principal da UI

## Visual design & UX direction

- Vite + React + Tailwind CSS + Lucide React (per `.bolt/prompt`; sem pacotes extra de UI); `@/` path alias
- Layout com sidebar e área de conteúdo principal
- Seletor de período reutilizado em todos os relatórios (mensal, trimestral, anual, intervalo personalizado)
- Dashboard: saldo de caixa, entradas/saídas, gráfico de evolução mensal, distribuição de atividades (Operacional, Investimento, Financiamento)
- Tabelas com pesquisa, filtros e linhas de resumo em todos os módulos
- Formato Kwanza: `15.000,00 Kz` aplicado globalmente
- Exportação (PDF pronto para impressão, Excel/CSV) e partilha por WhatsApp em todos os relatórios
- Componentes UI reutilizáveis construídos centralmente
- Auth UI: campo único de código de 6 dígitos para abas Empresa e Super Admin; aba Super Admin destacada em vermelho vs azul para Empresa
- Plano de Contas: árvore agrupada por Classe (1–7), expandir/recolher; pesquisa expande classes com resultados; cadeado nas contas oficiais
- Balancete: árvore indentada (Grau 2 > 3 > 4) com Débito/Crédito/Saldo em cada nível; filtros "só contas de movimento" / "só resumidas"; pesquisa também por nome da entidade
- DFC: agregada por conta-resumo; "Ver Detalhe" abre o Balancete da conta principal
- Diário de Caixa mostra nome da entidade ligada à conta (ex: "31.1.0001 - Domingas Pinto")
- Terceiros: abas Clientes / Fornecedores / Outros, pesquisa, criação/edição; botões de edição só visíveis a quem tem permissão; badge "Geral/Conta Sistema"
- Erros de execução nunca devem resultar em ecrã branco: error boundary no arranque mostra mensagem visível com botão "Recarregar"

## Decisions, constraints & rationale

- Supabase; migrações criam tabelas antes das políticas RLS; isolamento multi-tenant via RLS por `company_id`; políticas de membros usam `is_member_of_company` para evitar recursão
- Autenticação: apenas por código (6 dígitos), sem email/senha; `code_hash` guardado de forma segura (nunca armazenar códigos); edge functions `setup-super-admin` e `super-admin-login`; bloqueio após 5 tentativas falhadas em 15 minutos
- PGC Angola automático, editável e por empresa; seed único em `src/lib/pgc_angola.ts`; seed na criação da empresa; `ensure_pgc_for_existing_companies()` para empresas antigas
- Hierarquia de 4 graus (tabela `pgc_accounts`): pai, `level` (1–4), `is_movement`, `is_summary`; Graus 1–3 só agregam; Grau 4 é a única conta de movimento; contas-resumo nunca têm saldo próprio
- Códigos com padding de 4 dígitos no último nível (ex: 31.1.0001); migração converte códigos existentes; lançamentos ligados por ID; nível resumo 37.0 adicionado
- Numeração inteligente: sugestão = maior existente sob o pai + 1; código editável no modal salvo lançamentos existentes; duplicado mostra "Este código já existe para esta empresa"
- Ordenação numérica partilhada, segmento a segmento, aplicada em Plano de Contas, Balancete e Diário
- **Terceiros:** tabela de entidades (empresa, tipo, nome, NIF, telefone, email, ligação a conta de movimento) com RLS e auditoria; criar Cliente gera conta em 31.1, Fornecedor em 32.1, Outro em 37.0
- **Listagem de Terceiros baseada em contas:** derivada de contas de movimento em `chart_of_accounts` (31.1.X / 32.1.X / 37.0.X) com LEFT JOIN a `third_parties` por `account_id`; contas sem entidade mostram código, nome e NIF "-"
- `is_system` apenas impede APAGAR; nunca impede editar, desativar ou visualizar; código bloqueado se houver lançamentos
- Editar terceiro normal sincroniza entidade e conta ligada; desativar a Geral desativa a entidade ligada
- Permissões Terceiros: Responsável e Contabilista criam/editam; Caixa e Visualizador só consultam
- Eliminação de terceiros/contas: só sem movimentos; com movimentos, apenas desativa
- Diário de Caixa, Orçamento e DFC usam apenas contas de movimento ativas; lançamento em conta-resumo bloqueado
- Seed de Grau 3 pré-criado, nunca duplicando códigos
- 18 rubricas base DFC (método direto) por empresa; classes A-Operacionais, B-Investimento, C-Financiamento; soft-delete nas rubricas PGC
- Log de auditoria com timestamp e valores anterior/novo — sem eliminação física
- Subscrição: mensal/trimestral/anual; Multicaixa Express ou transferência; comprovativo pendente de aprovação
- Orçamento chaveado por conta PGC
- TypeScript estrito; typecheck e build sem erros antes de avisar o utilizador
- Testes funcionais realizados na empresa "Teste 3"
- **Deploy/SPA (correção de ecrã branco recorrente, 4.ª ocorrência):** causa raiz era o ficheiro `_redirects` viver na pasta de saída do build, sendo apagado a cada build — rotas como `/login` devolviam página vazia em produção. Fix: `_redirects` movido para `public/` para sobreviver a todos os builds. Error boundary em `main.tsx` como rede de segurança contra falhas de arranque. Ao reportar correções de ecrã branco, recordar ao utilizador força-recarregar (Ctrl+F5) para limpar cache
- `.bolt/prompt` é autoritativo para instruções globais de design e stack — não duplicado aqui

## Open questions & assumptions

- Painel Super Admin SaaS ainda não implementado — estrutura preparada
- Fluxo de aprovação de subscrição assume revisão manual do comprovativo
- Integração Multicaixa Express assumida como apenas UI nesta fase
- Armazenamento do upload de logo das empresas não confirmado
- Biblioteca de gráficos não definida além de compatível com React
- Mecanismo de entrega de códigos às empresas/Super Admin ainda não definido
- Estrutura de NIF dos terceiros assume validação simples (sem integração com registo oficial)
- Ecrã branco: confirmar com o utilizador que o fix do `_redirects` resolveu definitivamente após nova publicação