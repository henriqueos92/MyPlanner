# Limitações conhecidas e pendências

## Pendências da Etapa 2
- **Migrations ainda não aplicadas a nenhum Supabase real.** Os testes de RLS rodam em PGlite (Postgres real em
  WASM) com stub do Auth — fiel ao SQL, mas não ao ambiente Supabase completo. Validar com `supabase start`
  ou num projeto de desenvolvimento.
- **E2E autenticados não executados** (exigem Supabase local): cadastro, login/logout, persistência após reload,
  criação de workspace e aceite de convite estão escritos em `tests/e2e/authenticated.spec.ts`.
- **Edge Functions não executadas** (exigem Supabase CLI + Docker ou deploy).
- **Envio de e-mail de convite** só funciona com Resend configurado; sem isso o app mostra o link para copiar.
- Tipos do banco escritos à mão (regenerar com o CLI após o primeiro `db push`).
- Bundle principal ~293 KB gzip (React, Supabase Auth, Router, Zod, Dexie); otimizar na Etapa 7.

## Limitações de plataforma (iPadOS/Safari)
- PWA não acessa PencilKit; a escrita usará Pointer Events (pressão e inclinação são suportadas).
- Sem sincronização em segundo plano; o app sincroniza ao abrir, ao reconectar e durante o uso.
- Web Push só no iPadOS/iOS 16.4+ e com o app instalado na Tela de Início; não é garantido — lembretes também
  aparecerão dentro do app.
- Dados offline são mais duráveis com o app instalado (o Safari pode limpar dados de sites não instalados).
