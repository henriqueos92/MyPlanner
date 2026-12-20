/**
 * Escrita no Outlook: DESLIGADA por padrão. O My Planner só lê os calendários; nada criado no planner
 * vai para o Outlook. O servidor também recusa escrita sem OUTLOOK_ALLOW_WRITE=on (defesa dupla).
 */
export const OUTLOOK_WRITE_ENABLED = import.meta.env.VITE_OUTLOOK_ALLOW_WRITE === 'on'

/**
 * Login oficial da Microsoft (OAuth). Exige o app registrado no Microsoft Entra e as funções do
 * Outlook publicadas; até lá, a conexão é pelo link publicado do calendário (.ics).
 */
export const OUTLOOK_OAUTH_ENABLED = import.meta.env.VITE_OUTLOOK_OAUTH === 'on'
