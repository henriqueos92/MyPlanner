/**
 * Escrita no Outlook: DESLIGADA por padrão. O My Planner só lê os calendários; nada criado no planner
 * vai para o Outlook. O servidor também recusa escrita sem OUTLOOK_ALLOW_WRITE=on (defesa dupla).
 */
export const OUTLOOK_WRITE_ENABLED = import.meta.env.VITE_OUTLOOK_ALLOW_WRITE === 'on'
