/**
 * HeatIris Home — 2D table view + CSV/JSON export.
 * Secrets: omit/mask NEVER_SYNC kinds + password/token/cookie/apikey field keys.
 */
(function (global) {
  var NEVER_SYNC_KINDS = {
    password_secret: true,
    auth_token: true,
    api_key: true,
    auth_cookie: true,
  }

  var SECRET_KEY_RE =
    /(password|passwd|secret|token|cookie|apikey|api[_-]?key|authorization|auth[_-]?token|private[_-]?key)/i

  var MASK = '***'

  function isSecretKind(kind) {
    if (!kind) return false
    var k = String(kind).toLowerCase().replace(/-/g, '_')
    return !!NEVER_SYNC_KINDS[k]
  }

  function isSecretKey(key) {
    return SECRET_KEY_RE.test(String(key || ''))
  }

  function cellValue(v) {
    if (v == null) return ''
    if (typeof v === 'object') {
      try {
        return JSON.stringify(v)
      } catch (e) {
        return String(v)
      }
    }
    return v
  }

  /** Light flatten: one level of nested objects → dotted keys; deeper → JSON. */
  function flattenRow(obj, prefix) {
    var out = {}
    if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) {
      out[prefix || 'value'] = cellValue(obj)
      return out
    }
    Object.keys(obj).forEach(function (key) {
      var path = prefix ? prefix + '.' + key : key
      var val = obj[key]
      if (isSecretKey(key) || isSecretKey(path)) {
        if (val != null && val !== '') out[path] = MASK
        return
      }
      if (val != null && typeof val === 'object' && !Array.isArray(val)) {
        var nested = flattenRow(val, path)
        var nestedKeys = Object.keys(nested)
        if (nestedKeys.length <= 8) {
          nestedKeys.forEach(function (nk) {
            out[nk] = nested[nk]
          })
        } else {
          out[path] = cellValue(val)
        }
      } else {
        out[path] = cellValue(val)
      }
    })
    return out
  }

  function sanitizeRow(obj) {
    if (!obj || typeof obj !== 'object') return flattenRow(obj)
    if (isSecretKind(obj.kind)) {
      var slim = Object.assign({}, obj)
      ;['payload', 'value', 'secret', 'token', 'password', 'cookie', 'data'].forEach(
        function (k) {
          if (k in slim) slim[k] = MASK
        },
      )
      return flattenRow(slim)
    }
    return flattenRow(obj)
  }

  function collectColumns(rows) {
    var seen = {}
    var cols = []
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (k) {
        if (!seen[k]) {
          seen[k] = true
          cols.push(k)
        }
      })
    })
    return cols
  }

  function escapeCsv(v) {
    var s = v == null ? '' : String(v)
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
    return s
  }

  function toCsv(rows, cols) {
    var lines = [cols.map(escapeCsv).join(',')]
    rows.forEach(function (row) {
      lines.push(
        cols
          .map(function (c) {
            return escapeCsv(row[c])
          })
          .join(','),
      )
    })
    return lines.join('\n')
  }

  function downloadBlob(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' })
    var a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    document.body.appendChild(a)
    a.click()
    setTimeout(function () {
      URL.revokeObjectURL(a.href)
      a.remove()
    }, 0)
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  /**
   * @param {HTMLElement} root  #data-table section
   * @param {{ api: Function, t: Function, isOnline: Function }} deps
   */
  function mount(root, deps) {
    if (!root || !deps || typeof deps.api !== 'function') return null

    var api = deps.api
    var t = deps.t || function (k) { return k }
    var isOnline = deps.isOnline || function () { return true }

    var tabEl = root.querySelector('[data-table-tab]')
    var limitEl = root.querySelector('[data-table-limit]')
    var metaEl = root.querySelector('[data-table-meta]')
    var emptyEl = root.querySelector('[data-table-empty]')
    var scrollEl = root.querySelector('[data-table-scroll]')
    var tableEl = root.querySelector('[data-table-grid]')
    var btnRefresh = root.querySelector('[data-table-refresh]')
    var btnCsv = root.querySelector('[data-table-csv]')
    var btnJson = root.querySelector('[data-table-json]')

    var state = { tab: 'events', rows: [], cols: [], source: '', error: null }

    function limit() {
      var n = Number(limitEl && limitEl.value)
      return Number.isFinite(n) && n > 0 ? n : 200
    }

    function setEmpty(msg) {
      if (emptyEl) {
        emptyEl.hidden = !msg
        emptyEl.textContent = msg || ''
      }
      if (scrollEl) scrollEl.hidden = !!msg
    }

    function render() {
      if (metaEl) {
        var parts = []
        if (state.source) parts.push('source=' + state.source)
        parts.push('rows=' + state.rows.length)
        if (state.cols.length) parts.push('cols=' + state.cols.length)
        metaEl.textContent = parts.join(' · ')
      }
      if (!state.rows.length) {
        setEmpty(state.error || t('table.empty'))
        if (tableEl) tableEl.innerHTML = ''
        return
      }
      setEmpty('')
      var cols = state.cols
      var thead =
        '<thead><tr>' +
        cols.map(function (c) {
          return '<th scope="col">' + escapeHtml(c) + '</th>'
        }).join('') +
        '</tr></thead>'
      var tbody =
        '<tbody>' +
        state.rows
          .map(function (row) {
            return (
              '<tr>' +
              cols
                .map(function (c) {
                  var v = row[c]
                  return '<td title="' + escapeHtml(v == null ? '' : String(v)) + '">' +
                    escapeHtml(v == null ? '' : String(v)) +
                    '</td>'
                })
                .join('') +
              '</tr>'
            )
          })
          .join('') +
        '</tbody>'
      if (tableEl) tableEl.innerHTML = thead + tbody
    }

    function extractRows(tab, payload) {
      if (!payload) return { rows: [], source: '' }
      if (tab === 'events') {
        var ev = payload.events || []
        return { rows: ev.map(sanitizeRow), source: 'events' }
      }
      if (tab === 'nodes') {
        var nodes = payload.nodes || []
        return {
          rows: nodes.map(sanitizeRow),
          source: payload.source || 'graph',
        }
      }
      if (tab === 'edges') {
        var edges = payload.edges || []
        return {
          rows: edges.map(sanitizeRow),
          source: payload.source || 'graph',
        }
      }
      return { rows: [], source: '' }
    }

    function fetchTab(tab) {
      var lim = limit()
      if (tab === 'events') return api('/api/events?limit=' + lim)
      if (tab === 'nodes') {
        return api('/api/graph/nodes?limit=' + lim).catch(function () {
          return api('/api/graph').then(function (g) {
            return {
              source: g.source,
              demo: g.demo,
              total: (g.nodes || []).length,
              nodes: (g.nodes || []).slice(0, lim),
            }
          })
        })
      }
      if (tab === 'edges') {
        return api('/api/graph/edges?limit=' + lim).catch(function () {
          return api('/api/graph').then(function (g) {
            return {
              source: g.source,
              demo: g.demo,
              total: (g.edges || []).length,
              edges: (g.edges || []).slice(0, lim),
            }
          })
        })
      }
      return Promise.reject(new Error('unknown tab'))
    }

    function refresh() {
      state.tab = (tabEl && tabEl.value) || 'events'
      if (!isOnline()) {
        state.rows = []
        state.cols = []
        state.source = ''
        state.error = t('table.offline')
        render()
        return Promise.resolve()
      }
      if (metaEl) metaEl.textContent = t('table.loading')
      return fetchTab(state.tab)
        .then(function (payload) {
          var extracted = extractRows(state.tab, payload)
          state.rows = extracted.rows
          state.cols = collectColumns(state.rows)
          state.source = extracted.source
          state.error = null
          render()
        })
        .catch(function (e) {
          state.rows = []
          state.cols = []
          state.source = ''
          state.error = (e && e.message) || t('table.offline')
          render()
        })
    }

    function stamp() {
      var d = new Date()
      function p(n) {
        return n < 10 ? '0' + n : String(n)
      }
      return (
        d.getFullYear() +
        p(d.getMonth() + 1) +
        p(d.getDate()) +
        '-' +
        p(d.getHours()) +
        p(d.getMinutes())
      )
    }

    if (btnRefresh) btnRefresh.addEventListener('click', function () { refresh() })
    if (tabEl) tabEl.addEventListener('change', function () { refresh() })
    if (limitEl) limitEl.addEventListener('change', function () { refresh() })

    if (btnCsv) {
      btnCsv.addEventListener('click', function () {
        if (!state.rows.length) return
        var name = 'heatiris-' + state.tab + '-' + stamp() + '.csv'
        downloadBlob(name, toCsv(state.rows, state.cols), 'text/csv;charset=utf-8')
      })
    }
    if (btnJson) {
      btnJson.addEventListener('click', function () {
        if (!state.rows.length) return
        var name = 'heatiris-' + state.tab + '-' + stamp() + '.json'
        downloadBlob(
          name,
          JSON.stringify({ tab: state.tab, source: state.source, rows: state.rows }, null, 2),
          'application/json;charset=utf-8',
        )
      })
    }

    return { refresh: refresh, getState: function () { return state } }
  }

  global.HeatIrisTableExport = {
    mount: mount,
    sanitizeRow: sanitizeRow,
    flattenRow: flattenRow,
    toCsv: toCsv,
  }
})(typeof window !== 'undefined' ? window : globalThis)
