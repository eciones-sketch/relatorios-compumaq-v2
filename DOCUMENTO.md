# DOCUMENTO TÉCNICO — Relatórios Compumaq V2

## 1) Visão geral

O **Relatórios Compumaq V2** é uma aplicação web para consulta e exportação de relatórios operacionais/financeiros, com autenticação própria e integração com banco Firebird dos clientes.

- Frontend/Backend web: **Next.js** (App Router)
- Serviço de dados Firebird: **Node.js + Express** (`firebird-service`)
- Proxy HTTPS: **Apache**
- Orquestração de processos em produção: **PM2 do usuário root**

---

## 2) Arquitetura de produção

### 2.1 Componentes e portas

- **Apache (HTTPS público)**  
  - Domínio: `https://relatorios.compumaqtecnologia.com.br`
  - Faz proxy reverso para o Next.js interno.

- **relatorios-next (Next.js)**  
  - Porta interna: `3010`
  - Responsável por UI, autenticação, rotas `/api/*` e páginas de relatório.

- **firebird-service (Express)**  
  - Porta interna: `4010`
  - Executa queries no Firebird e retorna JSON para as rotas da aplicação.

### 2.2 Observação crítica de operação

Em produção, o controle efetivo está no **PM2 do root** (`/root/.pm2`).  
Comandos rodados apenas no PM2 do usuário `suporte` podem não afetar o serviço real.

---

## 3) Estrutura principal do projeto

Raiz do código local:

`C:\Users\Administrador\projects\relatorios-compumaq-v2`

Pastas/arquivos relevantes:

- `src/app/(dashboard)/relatorios/` → páginas de relatórios
- `src/app/api/relatorios/` → rotas API Next.js para relatórios
- `src/lib/firebird-proxy.ts` → cliente/proxy para `firebird-service`
- `src/lib/report-export.ts` → exportação PDF/WhatsApp/CSV (Excel)
- `src/hooks/useReportExport.ts` → hook de exportação reutilizável
- `src/components/layout/Sidebar.tsx` → menu lateral de navegação
- `services/firebird-service.js` → serviço Express com endpoints Firebird

---

## 4) Fluxo de autenticação e dados

1. Usuário autentica no Next.js (`/api/auth/login`).
2. A sessão é mantida por cookie JWT `session` (HttpOnly/Secure).
3. Ao consultar relatório, rota Next.js chama `firebird-service` na porta `4010`.
4. O `firebird-service` consulta o Firebird do cliente com os dados da sessão.
5. Resultado retorna para a tela e pode ser exportado (PDF/WhatsApp/CSV).

---

## 5) Relatórios e recursos já implementados

### Fechamento de Caixa por Operador

- Página: `src/app/(dashboard)/relatorios/fechamento-caixa-operador/page.tsx`
- Endpoint Firebird: `/fechamento-caixa-operador`
- Endpoint de operadores: `/usuarios-caixa`
- Observação: seleção de operador baseada em usuários cadastrados no banco do cliente.

### Produtos IBS/CBS

- Página: `src/app/(dashboard)/relatorios/produtos-ibs-cbs/page.tsx`
- API Next: `src/app/api/relatorios/produtos-ibs-cbs/route.ts`
- Endpoint Firebird: `/produtos-ibs-cbs`
- Filtros: `ncm`, `cest`, `semValor` e `limit`
- Regras aplicadas:
  - filtro por status ativo (detecção dinâmica do campo);
  - busca segura por NCM/CEST;
  - limite de registros para estabilidade.

### Exportações

- PDF padrão para relatórios.
- Compartilhamento WhatsApp com geração prévia de PDF.
- Exportação em CSV compatível com Excel (separador `;` e BOM UTF-8).

---

## 6) Deploy seguro (padrão operacional)

### 6.1 Princípios

- Não mexer em login/layout geral/outros relatórios sem necessidade.
- Alterações cirúrgicas por arquivo.
- Backup por arquivo antes de sobrescrever.
- Reiniciar somente processo necessário.

### 6.2 Sequência recomendada

1. Publicar apenas arquivos alterados.
2. Para mudanças em `src/*`:
   - limpar build anterior;
   - executar build;
   - reiniciar **apenas** `relatorios-next` no PM2 root.
3. Para mudanças só em `services/firebird-service.js`:
   - reiniciar **apenas** `firebird-service` no PM2 root.
4. Persistir estado PM2.
5. Validar `/login` e a rota alvo do relatório.

### 6.3 Comandos operacionais (referência)

```bash
sudo -u root bash -lc 'cd /opt/relatorios-compumaq && rm -rf .next && npm run build && pm2 restart relatorios-next && pm2 save'
```

```bash
sudo -u root pm2 restart firebird-service && sudo -u root pm2 save
```

---

## 7) Checklist rápido de validação pós-deploy

- `https://relatorios.compumaqtecnologia.com.br/login` abre normalmente
- login de usuário válido funciona
- menu de relatórios abre sem tela branca
- relatório alterado consulta dados sem erro SQL
- exportação PDF funciona
- exportação WhatsApp envia PDF
- exportação Excel/CSV baixa arquivo corretamente

---

## 8) Troubleshooting (incidentes já conhecidos)

### 8.1 “This page couldn’t load” em `/relatorios`
- Causa comum: rota índice ausente/404 no build ativo.
- Ação: garantir página índice com redirect e refazer build limpo.

### 8.2 `EADDRINUSE: 3010`
- Causa comum: processo `next-server` órfão ocupando porta.
- Ação: identificar PID da porta 3010, encerrar órfão e reiniciar `relatorios-next` no PM2 root.

### 8.3 Firebird com `Table/Column unknown`
- Causa: diferenças de schema por cliente.
- Ação: usar detecção dinâmica de tabela/campo no `firebird-service.js`.

---

## 9) Acesso operacional (sem credenciais em texto)

- Servidor: `100.94.37.35:22`
- Usuário de acesso: `suporte`
- PM2 de produção: `root`
- Diretório da aplicação no servidor: `/opt/relatorios-compumaq`
- Política: senhas/chaves devem permanecer fora do repositório (cofre seguro).

---

## 10) Observações finais

- Este documento descreve o estado operacional do projeto e o fluxo seguro de manutenção.
- Em mudanças futuras, priorizar sempre deploy cirúrgico + validação de rota específica.
- Evitar alterações amplas quando a demanda for localizada em um único relatório.