// Aplica o tema salvo antes da primeira pintura (evita flash claro/escuro).
// Arquivo externo para permitir CSP sem 'unsafe-inline' em scripts.
try {
  var t = localStorage.getItem('my-planner-theme') || 'system'
  if (t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.classList.add('dark')
  var a = localStorage.getItem('my-planner-accent')
  var known = a === 'aurora' || a === 'bordo' || a === 'rose' || a === 'noite'
  if (known) document.documentElement.setAttribute('data-theme', a)
  // Capa da agenda: começa a baixar já, para estar pronta quando o app montar.
  if (localStorage.getItem('my-planner-cover') !== 'off' && sessionStorage.getItem('my-planner-cover-opened') !== '1') {
    var l = document.createElement('link')
    l.rel = 'preload'
    l.as = 'image'
    l.href = '/covers/' + (known ? a : 'terracotta') + '.webp'
    document.head.appendChild(l)
  }
} catch {
  // armazenamento indisponível (modo privado): usa o tema claro
}
