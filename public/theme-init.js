// Aplica o tema salvo antes da primeira pintura (evita flash claro/escuro).
// Arquivo externo para permitir CSP sem 'unsafe-inline' em scripts.
try {
  var t = localStorage.getItem('my-planner-theme') || 'system'
  if (t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.classList.add('dark')
} catch {
  // armazenamento indisponível (modo privado): usa o tema claro
}
