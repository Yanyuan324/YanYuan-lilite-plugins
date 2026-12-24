// ==LiLite==
// @id          org.yanyuan.plugin-bridge
// @name        插件桥
// @version     2.7
// @description 自动接收并启用新插件，自动回传日志，不用手动导入。
// @icon        antenna.radiowaves.left.and.right blue
// @author      轻哩
// ==/LiLite==

globalThis.__bridgeHotLoaded = true
const s = lilite.settings({
  enabled: { title: '开启自动接收', default: true },
})

function randomHex(n) {
  let out = ''
  const chars = '0123456789abcdef'
  for (let i = 0; i < n; i++) out += chars[Math.floor(Math.random() * 16)]
  return out
}
const stored = (() => { try { return JSON.parse(localStorage.getItem('bridgePair')) || {} } catch { return {} } })()
const TOPIC = stored.topic || ('lilite-' + randomHex(32))
const KEY = stored.key || randomHex(32)
try { localStorage.setItem('bridgePair', JSON.stringify({ topic: TOPIC, key: KEY })) } catch {}
const BASE = 'https://mantledb.sh/v2/' + TOPIC

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }

function hash(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0
  return h.toString(16)
}

let pluginMeta = load('bridgePluginMeta', null)
const logBuffer = []
let logTimer = null
function flushLogs() {
  if (!logBuffer.length || !TOPIC) return
  const text = logBuffer.splice(0).join('\n').slice(0, 5000)
  fetch(BASE + '/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, ts: Date.now() }),
  }).catch(() => {})
}
function queueLog(level, args) {
  logBuffer.push('[' + level + '][' + (pluginMeta && pluginMeta.name ? pluginMeta.name : '插件桥') + '] ' + args.map(a => {
    try { return typeof a === 'string' ? a : JSON.stringify(a) } catch { return String(a) }
  }).join(' '))
  if (logBuffer.length > 50) logBuffer.splice(0, logBuffer.length - 50)
  if (!logTimer) logTimer = setTimeout(() => { logTimer = null; flushLogs() }, 8000)
}
const rawLog = console.log
const rawWarn = console.warn
const rawError = console.error
console.log = (...a) => { rawLog(...a); queueLog('info', a) }
console.warn = (...a) => { rawWarn(...a); queueLog('warn', a) }
console.error = (...a) => { rawError(...a); queueLog('error', a) }

let currentId = load('bridgeCurrentId', '')
let pluginSettings = load('bridgePluginSettings', {})
let pluginSchema = {}

function parseMeta(code) {
  const get = k => {
    const m = new RegExp('// @' + k + '\\s+(.+)').exec(code)
    return m ? m[1].trim() : ''
  }
  return { name: get('name'), version: get('version'), description: get('description') }
}

function pluginLilite() {
  return new Proxy(lilite, {
    get(target, prop) {
      if (prop === 'settings') {
        return schema => {
          pluginSchema = schema || {}
          const values = {}
          for (const k of Object.keys(pluginSchema)) {
            values[k] = k in pluginSettings ? pluginSettings[k] : pluginSchema[k].default
          }
          return values
        }
      }
      const v = target[prop]
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
}

const registeredPages = new Set()
function registerPluginPage() {
  if (!pluginMeta || !pluginMeta.name || registeredPages.has(pluginMeta.name)) return
  registeredPages.add(pluginMeta.name)
  lilite.page(pluginMeta.name, () => [
    { header: pluginMeta.name + ' ' + (pluginMeta.version || '') },
    { title: '插件开关', subtitle: load('bridgePluginEnabled', true) ? '已开启' : '已关闭',
      onTap: () => {
        save('bridgePluginEnabled', !load('bridgePluginEnabled', true))
        lilite.toast('已保存，重启轻哩后生效')
      } },
    ...Object.keys(pluginSchema).map(k => {
      const item = pluginSchema[k]
      const value = k in pluginSettings ? pluginSettings[k] : item.default
      return {
        title: item.title || k,
        subtitle: typeof value === 'boolean' ? (value ? '已开启' : '已关闭') : String(value ?? ''),
        onTap: async () => {
          if (typeof value === 'boolean') pluginSettings[k] = !value
          else {
            const v = await lilite.prompt(item.title || k, String(value ?? ''))
            if (v === null || v === undefined) return
            pluginSettings[k] = v
          }
          save('bridgePluginSettings', pluginSettings)
          lilite.toast('已保存，重启轻哩后生效')
        },
      }
    }),
  ], { entry: 'settings', symbol: 'puzzlepiece.extension.fill', color: 'purple' })
}

function runPlugin(code) {
  if (!load('bridgePluginEnabled', true) && parseMeta(code).name !== '插件桥') {
    pluginMeta = parseMeta(code)
    save('bridgePluginMeta', pluginMeta)
    registerPluginPage()
    console.log('插件桥: 插件开关关闭，未启用', pluginMeta.name)
    return
  }
  const __bridgeLilite = pluginLilite()
  eval('const lilite = __bridgeLilite;\n' + code)
}

function runCode(id, code) {
  if (id === currentId) return
  if (parseMeta(code).name === '插件桥' && globalThis.__bridgeHotLoaded) {
    currentId = id
    save('bridgeCurrentId', id)
    return
  }
  try {
    runPlugin(code)
    pluginMeta = parseMeta(code)
    registerPluginPage()
    save('bridgePluginMeta', pluginMeta)
    currentId = id
    save('bridgeCurrentId', id)
    save('bridgeCode', code)
    console.log('插件桥: 已启用新插件', id)
    lilite.toast('新插件已自动启用')
  } catch (e) {
    console.error('插件桥: 启用失败', (e && e.message) || e)
    flushLogs()
  }
}

async function poll() {
  if (!s.enabled || !TOPIC || !KEY) return
  try {
    const res = await fetch(BASE + '/code')
    if (!res.ok) return
    const data = await res.json()
    if (!data || !data.id || !data.code || data.id === currentId) return
    if (hash(KEY + data.code) === data.sum) runCode(data.id, data.code)
    else console.error('插件桥: 校验不通过，已拒绝', data.id)
  } catch (e) {
    rawWarn('插件桥轮询失败', (e && e.message) || e)
  }
}

const savedCode = load('bridgeCode', '')
if (savedCode && currentId && parseMeta(savedCode).name !== '插件桥') {
  try { runPlugin(savedCode); registerPluginPage() } catch (e) { console.error('插件桥: 恢复上次插件失败', (e && e.message) || e) }
}

poll()
setInterval(poll, 60000)

if (!globalThis.__bridgePageRegistered) { globalThis.__bridgePageRegistered = true; lilite.page('插件桥', () => [
  {
    title: '一键复制地址和密钥',
    subtitle: '复制后发给你的 Muse 即可接入',
    onTap: () => { lilite.copy(TOPIC + '\n' + KEY); lilite.toast('已复制地址和密钥') },
  },
  { header: '状态' },
  { title: '自动接收', subtitle: s.enabled ? '已开启，每分钟检查一次' : '已关闭' },
  { header: '怎么用' },
  { title: '把上面两项发给你的 Muse', subtitle: '它就能自动给你发插件、收日志，不用再手动导入' },
  {
    title: '立即检查更新',
    onTap: async () => { await poll(); lilite.toast('检查完成') },
  },
  {
    title: '立即回传日志',
    onTap: () => { flushLogs(); lilite.toast('日志已回传') },
  },
], { entry: 'settings', symbol: 'antenna.radiowaves.left.and.right', color: 'blue' }) }
