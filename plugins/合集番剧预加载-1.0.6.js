// ==LiLite==
// @id          org.yanyuan.next-episode-prefetch
// @name        合集/番剧预加载
// @version     1.0.6
// @description 看合集或番剧时提前缓存下一集和弹幕，并算好片头广告等空降片段，播完直接接上不用等缓冲。
// @icon        play.circle.fill purple
// @author      衍远
// ==/LiLite==

const s = lilite.settings({
  enabled: { title: '开启预加载', default: true },
  triggerAt: {
    title: '看到多少开始预加载',
    default: 80,
    options: [50, 60, 70, 80, 90],
    description: '当前集看到这个百分比时，开始缓存下一集',
  },
  cachePercent: {
    title: '缓存下一集多少',
    default: 30,
    options: [10, 20, 30, 50, 100],
    description: '提前缓存下一集内容的百分比',
  },
  danmaku: { title: '弹幕一起预加载', default: true },
  aiSkip: { title: 'AI 空降预计算', default: true, description: '提前算好片头广告等可跳过片段，会用你配的 AI 额度' },
  tip: {
    title: '预加载提示文字',
    default: '下一集已预加载~',
    description: '下一集开始播放且已预加载时弹出；留空则不提示',
  },
})

const CHUNK = 128 * 1024
const TIMEOUT = 15000
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
const withTimeout = (p, label, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(label + '超时')), ms || TIMEOUT)
  Promise.resolve(p).then(
    v => { clearTimeout(timer); resolve(v) },
    e => { clearTimeout(timer); reject(e) },
  )
})

let learnedQn = load('learnedQn', 0)
let selfPlayurl = 0
function learn(req) {
  if (selfPlayurl) return
  const qn = Number(req && req.query && req.query.qn) || 0
  if (qn >= 16 && qn <= 127 && qn !== learnedQn) {
    learnedQn = qn
    save('learnedQn', qn)
  }
}
lilite.api.request('/x/player/playurl', learn)
lilite.api.request('/pgc/player/web/playurl', learn)

const doneKeys = new Set()
let busy = false
let pending = null
let queuedJob = null

function epFromLink(str) {
  if (!str) return 0
  const m = /(?:bangumi\/play\/ep|ep_id=)(\d+)/.exec(String(str))
  return m ? Number(m[1]) : 0
}

function streamUrls(st) {
  const urls = []
  const push = u => { if (u && !urls.includes(u)) urls.push(u) }
  push(st.baseUrl || st.base_url)
  for (const u of st.backupUrl || st.backup_url || []) push(u)
  return urls
}

function pickStreams(data) {
  const qn = learnedQn || 80
  const videos = (data.dash && data.dash.video) || []
  const audios = (data.dash && data.dash.audio) || []
  let video = null
  if (videos.length) {
    const under = videos.filter(v => (v.id || 0) <= qn)
    const pool = under.length ? under : videos
    const coded = pool.filter(v => v.codecid === 12)
    const from = coded.length ? coded : pool
    const pick = from.slice().sort((a, b) =>
      ((b.id || 0) - (a.id || 0)) || (b.bandwidth || 0) - (a.bandwidth || 0))[0]
    video = { urls: streamUrls(pick), bandwidth: pick.bandwidth || 0 }
  }
  let audio = null
  if (audios.length) {
    const std = audios.filter(a => (a.bandwidth || 0) <= 320000)
    const pick = (std.length ? std : audios).slice()
      .sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0]
    audio = { urls: streamUrls(pick), bandwidth: pick.bandwidth || 0 }
  }
  if (!video) {
    const durl = (data.durl || []).filter(d => d && d.url)
    if (durl.length) video = { urls: durl.flatMap(d => [d.url, ...(d.backup_url || [])]), bandwidth: 0 }
  }
  if (!video || !video.urls.length) throw new Error('没有拿到播放地址')
  return { video, audio }
}

async function streamInfo(job) {
  selfPlayurl += 1
  try {
    const qn = learnedQn || 80
    if (job.pgc) {
      const q = { ep_id: job.epId, cid: job.cid, qn, fnver: 0, fnval: 4048, fourk: 1 }
      if (job.aid) q.avid = job.aid
      if (job.bvid) q.bvid = job.bvid
      const res = await withTimeout(lilite.bili.get('/pgc/player/web/playurl', q), '取播放地址')
      const data = res.result || res.data || {}
      if (data.is_preview) throw new Error('下一集需要大会员，跳过')
      return pickStreams(data)
    }
    const res = await withTimeout(lilite.bili.get('/x/player/playurl', {
      bvid: job.bvid, cid: job.cid, qn, fnver: 0, fnval: 4048, fourk: 1,
    }), '取播放地址')
    return pickStreams(res.data || {})
  } finally {
    selfPlayurl -= 1
  }
}

async function downloadRange(url, total, startAt, allow200) {
  let done = startAt || 0
  while (done < total) {
    const end = Math.min(total, done + CHUNK) - 1
    const res = await withTimeout(fetch(url, {
      headers: {
        Range: 'bytes=' + done + '-' + end,
        Referer: 'https://www.bilibili.com',
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    }), '下载')
    if (res.status === 416) break
    if (!res.ok) { const err = new Error('视频服务器返回 ' + res.status); err.done = done; throw err }
    if (res.status !== 206) {
      if (allow200 && res.status === 200) {
        const len = Number(res.headers && res.headers.get ? res.headers.get('content-length') : 0)
        if (res.body && res.body.getReader) {
          const reader = res.body.getReader()
          let got = 0
          while (got < total) {
            const part = await withTimeout(reader.read(), '下载')
            if (part.done) break
            got += part.value ? part.value.byteLength : 0
          }
          try { await reader.cancel() } catch {}
          return Math.min(got, total)
        }
        if (len && len > 1024 * 1024) return total
        await withTimeout(res.arrayBuffer(), '下载')
        return total
      }
      const err = new Error('视频服务器不支持分段下载'); err.done = done; throw err
    }
    let actualEnd = end
    let fileSize = 0
    const cr = res.headers && res.headers.get ? res.headers.get('content-range') : ''
    if (cr) {
      const m = /bytes\s+(\d+)-(\d+)\/(\d+)/.exec(cr)
      if (m) { actualEnd = Number(m[2]); fileSize = Number(m[3]) }
    }
    const size = typeof res.arrayBuffer === 'function'
      ? (await withTimeout(res.arrayBuffer(), '下载')).byteLength
      : (await withTimeout(res.text(), '下载')).length
    done = Math.max(done + size, actualEnd + 1)
    if (fileSize && done >= fileSize) break
    if (size === 0) break
  }
  return done
}

async function firstBytes(urls, total) {
  let lastErr = null
  let done = 0
  for (const url of urls) {
    try {
      done = await downloadRange(url, total, done)
      return
    } catch (e) {
      lastErr = e
      if (e && e.done) done = Math.max(done, e.done)
    }
  }
  throw lastErr || new Error('下载失败')
}

const target = (bandwidth, durationSec, cap) => {
  const percent = Math.min(100, Math.max(1, Number(s.cachePercent) || 30))
  const seconds = (durationSec || 600) * percent / 100
  return bandwidth
    ? Math.min(cap, Math.max(256 * 1024, Math.round(bandwidth / 8 * seconds)))
    : Math.min(cap, 20 * 1024 * 1024)
}

async function prefetch(job) {
  if (doneKeys.has(job.key)) return
  if (busy) { queuedJob = job; return }
  busy = true
  try {
    if (s.danmaku !== false) await prefetchDanmaku(job)
    if (s.aiSkip !== false) await precomputeSegments(job)
    const { video, audio } = await streamInfo(job)
    await firstBytes(video.urls, target(video.bandwidth, job.durationSec, 300 * 1024 * 1024))
    if (audio && audio.urls.length) {
      try { await firstBytes(audio.urls, target(audio.bandwidth, job.durationSec, 30 * 1024 * 1024)) } catch {}
    }
    doneKeys.add(job.key)
    if (doneKeys.size > 16) doneKeys.delete(doneKeys.values().next().value)
    console.log('下一集预加载完成', job.label || job.key)
  } catch (e) {
    console.warn('下一集预加载失败', job.key, (e && e.message) || e)
  } finally {
    busy = false
    if (queuedJob) {
      const next = queuedJob
      queuedJob = null
      prefetch(next)
    }
  }
}

async function findNext(video, state) {
  if (video.bvid) {
    const res = await withTimeout(lilite.bili.get('/x/web-interface/view', { bvid: video.bvid }), '取视频信息')
    const v = res.data || {}
    if (v.ugc_season) {
      const eps = (v.ugc_season.sections || []).flatMap(sec => sec.episodes || [])
      let i = state && state.cid ? eps.findIndex(e => e.cid === state.cid) : -1
      if (i < 0) i = eps.findIndex(e => e.bvid === video.bvid)
      const next = i >= 0 ? eps[i + 1] : null
      if (next && next.bvid && next.cid) {
        return { bvid: next.bvid, cid: next.cid, durationSec: (next.arc && next.arc.duration) || next.duration || 0, key: next.bvid + '#' + next.cid, label: '合集下一集' }
      }
      return null
    }
    var redirect = v.redirect_url
  }
  const ep = Number(video.ep_id || 0) || epFromLink(video.url) || epFromLink(redirect)
  if (!ep) return null
  const res = await withTimeout(lilite.bili.get('/pgc/view/web/season', { ep_id: ep }), '取番剧信息')
  const data = res.result || res.data || {}
  const match = e => !!e && (e.id === ep ||
    (video.bvid && e.bvid === video.bvid) ||
    (state && state.cid && e.cid === state.cid))
  const main = data.episodes || []
  const i = main.findIndex(match)
  let next = i >= 0 ? main[i + 1] : null
  if (!next) {
    const all = (data.section || []).flatMap(sec => sec.episodes || [])
    const j = all.findIndex(match)
    if (j >= 0) next = all[j + 1]
  }
  if (!next || !next.cid) return null
  return {
    bvid: next.bvid || '',
    cid: next.cid,
    aid: next.aid || 0,
    epId: next.id,
    pgc: true,
    key: next.bvid ? next.bvid + '#' + next.cid : 'ep' + next.id + '#' + next.cid,
    durationSec: next.duration ? (next.duration > 10000 ? Math.round(next.duration / 1000) : next.duration) : 0,
    label: '番剧下一集',
  }
}

lilite.player.on('start', (video, state) => {
  if (state && state.quality >= 16 && state.quality <= 127 && state.quality !== learnedQn) {
    learnedQn = state.quality
    save('learnedQn', learnedQn)
  }
  const key = video.bvid && state && state.cid ? video.bvid + '#' + state.cid : ''
  const ep = Number(video.ep_id || 0) || epFromLink(video.url)
  const epKey = ep && state && state.cid ? 'ep' + ep + '#' + state.cid : ''
  if (doneKeys.has(key) || doneKeys.has(epKey)) {
    const text = String(s.tip ?? '').trim()
    if (text) lilite.toast(text)
  }
  pending = s.enabled ? { video, state, done: false, tries: 0 } : null
})

lilite.player.on('time', async (video, state) => {
  if (!pending || pending.done || !s.enabled) return
  if (!state || !state.duration) return
  const trigger = Math.min(99, Math.max(1, Number(s.triggerAt) || 80)) / 100
  if (state.time < state.duration * trigger && (state.duration <= 180 || state.duration - state.time > 60)) return
  pending.done = true
  const cur = pending
  try {
    const job = await findNext(cur.video, cur.state)
    if (pending !== cur) return
    if (job) await prefetch(job)
  } catch (e) {
    console.warn('查找下一集失败', (e && e.message) || e)
    if (pending === cur && cur.tries < 2) { cur.tries += 1; cur.done = false }
  }
})

const segmentCache = new Map()

async function precomputeSegments(job) {
  try {
    const params = { cid: job.cid }
    if (job.bvid) params.bvid = job.bvid
    if (job.aid) params.aid = job.aid
    const res = await withTimeout(lilite.bili.get('/x/player/wbi/v2', params), '取章节')
    const points = (res.data && res.data.view_points) || []
    if (!points.length) return
    const list = points.map(p => ({
      start: p.from || 0,
      end: p.to || 0,
      title: p.content || '片段',
    })).filter(p => p.end > p.start)
    if (!list.length) return
    let segments = list
      .filter(p => /片头|片尾|广告|恰饭|推广|赞助|抽奖|带货/.test(p.title))
      .map(p => ({ ...p, action: 'skip' }))
    try {
      const r = await withTimeout(lilite.ai({
        system: '你是视频片段分析助手，只返回 JSON。',
        prompt: '下面是视频章节列表，判断哪些是片头、片尾、广告、恰饭推广等可以跳过的片段，返回 {"skip":[章节序号]}，序号从 0 开始，没有就返回空数组：\n' +
          list.map((p, i) => i + '. ' + p.start + '-' + p.end + '秒 ' + p.title).join('\n'),
        json: true,
      }), 'AI 分析', 30000)
      if (r && Array.isArray(r.skip) && r.skip.length) {
        segments = [...new Set(r.skip.filter(i => Number.isInteger(i) && list[i]))].map(i => ({ ...list[i], action: 'skip' }))
      }
    } catch {}
    if (segments.length) {
      segmentCache.set(String(job.cid), segments)
      if (segmentCache.size > 16) segmentCache.delete(segmentCache.keys().next().value)
    }
  } catch (e) {
    console.warn('空降片段预计算失败', job.key, (e && e.message) || e)
  }
}

async function prefetchDanmaku(job) {
  try {
    await downloadRange('https://api.bilibili.com/x/v1/dm/list.so?oid=' + job.cid, 512 * 1024, 0, true)
  } catch {}
}

lilite.player.segments((video, state) => {
  const cid = (state && state.cid) || video.cid
  return cid ? segmentCache.get(String(cid)) : undefined
})
