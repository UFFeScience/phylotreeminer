import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// `src/services/http.js` usa caminho relativo por padrão (API_URL = '') —
// correto atrás do proxy nginx de produção (`nginx.conf`, raiz do repo), mas
// sem equivalente em `vite dev`: sem isto, toda chamada relativa cai no
// próprio vite, que devolve `index.html` para rota não reconhecida (fallback
// de SPA), e o front tenta fazer JSON.parse de HTML (achado ao vivo em
// DEC-092, reproduzido em `/projects`). Espelha os mesmos caminhos extras que
// `nginx.conf` de produção proxia fora de `/api/`/`/ws` — as rotas de topo
// sem prefixo que `Backend/src/routers/{execution,input_data}_router.py`
// ainda expõem (`/projects`, `/browse`, `/dataFolders`, `/file`,
// `/inputs_data`, `/upload-data`, `/uploaded-data`).
const BACKEND_PROXY_EXTRA_PATHS = [
  '/projects',
  '/browse',
  '/dataFolders',
  '/file',
  '/inputs_data',
  '/upload-data',
  '/uploaded-data',
]

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // F-2: o alvo do proxy vem do mesmo `VITE_API_URL` que o app usa em
  // runtime (src/config.js) — nenhum endereço fixo se o `.env.development`
  // for sobrescrito. Só usado por quem optar por chamar caminhos relativos
  // (`/api/...`) durante `vite dev`; o app hoje chama a URL absoluta.
  // `'.'` (não `process.cwd()`): este arquivo cai sob `globals: browser` do
  // eslint.config.js compartilhado, que não conhece `process` — e o Vite já
  // roda a partir da raiz do projeto de qualquer forma.
  const env = loadEnv(mode, '.', 'VITE_')
  const backend = env.VITE_API_URL

  return {
    plugins: [react()],
    server: backend
      ? {
          proxy: {
            '/api': { target: backend, changeOrigin: true },
            '/ws': { target: backend, changeOrigin: true, ws: true },
            ...Object.fromEntries(
              BACKEND_PROXY_EXTRA_PATHS.map((path) => [
                path,
                { target: backend, changeOrigin: true },
              ]),
            ),
          },
        }
      : undefined,
  }
})
