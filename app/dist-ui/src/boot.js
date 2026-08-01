/**
 * Boot splash — polls heatiris serve health, then hands off to Home (index.html).
 * Rust normally navigates after serve is up; this is a fallback when navigate races
 * or the splash stays on the asset:// frontendDist.
 */
const statusEl = document.getElementById('status')
const hintEl = document.querySelector('.hint')

const MAX_ATTEMPTS = 80 // ~32s at 400ms
let attempt = 0
let stopped = false

function portsToTry() {
  const q = Number(new URLSearchParams(location.search).get('port') || 0)
  const injected = Number(window.__HEATIRIS_PORT__ || 0)
  const start = (q > 0 && q < 65536 ? q : 0) || (injected > 0 && injected < 65536 ? injected : 0) || 7788
  const list = []
  for (let i = 0; i < 32; i++) list.push(start + i)
  if (!list.includes(7788)) list.unshift(7788)
  return [...new Set(list)]
}

function showError(detail) {
  stopped = true
  if (statusEl) {
    statusEl.textContent = detail
    statusEl.style.color = '#f85149'
    statusEl.style.whiteSpace = 'pre-wrap'
    statusEl.style.textAlign = 'left'
  }
  if (hintEl) {
    hintEl.textContent =
      'Manual start (PowerShell):\n' +
      'node <repo>\\packages\\cli\\bin\\heatiris.mjs serve --port 7788 --client-dir <repo>\\client\n\n' +
      'Then reopen HeatIris, or set HEATIRIS_NODE / HEATIRIS_CLI.'
    hintEl.style.whiteSpace = 'pre-wrap'
    hintEl.style.textAlign = 'left'
  }
}

async function probe(port) {
  const base = `http://127.0.0.1:${port}`
  const res = await fetch(`${base}/api/health`, { cache: 'no-store' })
  if (!res.ok) return null
  let body = null
  try {
    body = await res.json()
  } catch {
    body = {}
  }
  if (body && (body.service === 'heatiris' || body.ok === true)) {
    return base
  }
  return null
}

async function tick() {
  if (stopped) return
  attempt += 1
  const ports = portsToTry()
  if (statusEl) {
    statusEl.textContent = `Connecting 127.0.0.1:${ports[0]}… · attempt ${attempt}`
  }

  for (const port of ports) {
    try {
      const base = await probe(port)
      if (base) {
        location.replace(`${base}/index.html`)
        return
      }
    } catch {
      /* serve not ready on this port */
    }
  }

  if (attempt >= MAX_ATTEMPTS) {
    showError(
      'Timed out waiting for heatiris serve.\n' +
        'The desktop shell should start it automatically — check that Node.js ≥ 20 is installed.',
    )
    return
  }
  setTimeout(tick, 400)
}

window.addEventListener('heatiris:port', () => {
  attempt = 0
  stopped = false
  tick()
})

tick()
