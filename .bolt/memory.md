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
- Auth UI: campo único de código de 6 dígitos; abas Empresa vs Super Admin (Super Admin destacada em vermelho, Empresa em azul)
- Plano de Contas: árvore agrupada por Classe (1–7), expandir/recolher; pesquisa expande classes com resultados; cadeado nas contas oficiais
- Balancete: árvore indentada (Grau 2 > 3 > 4) com Débito/Crédito/Saldo em cada nível; filtros "só contas de movimento" / "só resumidas"; pesquisa também por nome da entidade
- DFC: agregada por conta-resumo; "Ver Detalhe" abre o Balancete da conta principal
- Diário de Caixa mostra nome da entidade ligada à conta (ex: nomes de terceiros)
- Terceiros: abas Clientes / Fornecedores / Outros, pesquisa, criação/edição; botões de edição só visíveis a quem tem permissão; badge "Geral/Conta Sistema"
- Ecrãs de erro nunca devem ficar em branco/preto: error boundary no arranque mostra mensagem visível com botão "Recarregar"

## Decisions, constraints & rationale

- Supabase; migrações criam tabelas antes das políticas RLS; isolamento multi-tenant via RLS por `company_id`; políticas de membros usam `is_member_of_company` para evitar recursão
- Autenticação: apenas por código (6 dígitos), sem email/senha; `code_hash` guardado de forma segura (nunca armazenar códigos em memória, memória do projeto ou código); edge functions `setup-super-admin` e `super-admin-login`; bloqueio após 5 tentativas falhadas em 15 minutos
- **Login unificado:** o ecrã principal tenta primeiro o acesso de empresa; se o código não pertencer a nenhuma, valida-o automaticamente como Super Admin e abre o painel dentro da app — sem exigir URL manual. A porta `/admin` mantém-se como acesso direto
- **Causa raiz do login Super Admin falhado (resolvida):** conta de Super Admin criada diretamente na base de dados em vez de via API de auth, ficando sem identidade de email registada — sem ela o serviço de sessões nunca emite acesso. Corrigido criando a identidade pela API oficial
- **Auto-reparação no login:** se a validação do código passar mas a criação de sessão falhar, o edge function repõe as credenciais da conta pelos canais oficiais de auth e tenta novamente — robusto a contas criadas fora do procedimento normal. Nunca registar/expor códigos de acesso em mensagens ou código
- Regras para contas de auth criadas manualmente na BD: devem incluir identidade de email e associações obrigatórias; preferir sempre a API oficial de auth
- PGC Angola automático, editável e por empresa; seed único em `src/lib/pgc_angola.ts`; seed na criação da empresa; `ensure_pgc_for_existing_companies()` para empresas antigas
- Hierarquia de 4 graus (tabela `pgc_accounts`): pai, `level` (1–4), `is_movement`, `is_summary`; Graus 1–3 só agregam; Grau 4 é a única conta de movimento; contas-resumo nunca têm saldo próprio
- Códigos com padding de 4 dígitos no último nível (ex: 31.1.0001); lançamentos ligados por ID; nível resumo 37.0 adicionado
- Numeração inteligente: sugestão = maior existente sob o pai + 1; código editável no modal salvo lançamentos existentes
- Ordenação numérica partilhada, segmento a segmento, aplicada em Plano de Contas, Balancete e Diário
- **Terceiros:** tabela de entidades (empresa, tipo, nome, NIF, telefone, email, ligação a conta de movimento) com RLS e auditoria; criar Cliente gera conta em 31.1, Fornecedor em 32.1, Outro em 37.0
- **Listagem de Terceiros baseada em contas:** derivada de contas de movimento em `chart_of_accounts` com LEFT JOIN a `third_parties` por `account_id`; contas sem entidade mostram código, nome e NIF "-"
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
- **Deploy/SPA:** `_redirects` vive em `public/` para sobreviver a builds; error boundary em `main.tsx` como rede de segurança
- **Preview preto:** causa foi a app não receber variáveis de ligação à BD quando o servidor arrancou antes do `.env`; corrigido com fallbacks resilientes (sem guardar valores reais). `npm run dev` manual é bloqueado no ambiente — preview recupera ao reiniciar servidor + Ctrl+F5
- `.bolt/prompt` é autoritativo para instruções globais de design e stack — não duplicado aqui

## Open questions & assumptions

- Painel Super Admin SaaS ainda não implementado — estrutura preparada
- Fluxo de aprovação de subscrição assume revisão manual do comprovativo
- Integração Multicaixa Express assumida como apenas UI nesta fase
- Armazenamento do upload de logo das empresas não confirmado
- Biblioteca de gráficos não definida além de compatível com React
- Mecanismo de entrega de códigos às empresas/Super Admin ainda não definido
- Estrutura de NIF dos terceiros assume validação simples (sem integração com registo oficial)
- Preview: confirmar com o utilizador que o fallback das variáveis de ligação resolveu o ecrã preto
- Ecrã branco: confirmar que o fix do `_redirects` resolveu definitivamente após nova publicação
- Login unificado: **confirmar que a correção da identidade de auth + auto-reparação resolve o login Super Admin no ecrã principal** (aguardar teste do utilizador; se falhar, pedir descrição exata do ecrã/erro)