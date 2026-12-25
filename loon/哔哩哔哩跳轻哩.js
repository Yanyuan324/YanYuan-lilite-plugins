const url = $request.url
let target = ''
const bv = url.match(/BV[0-9A-Za-z]+/)
const ep = url.match(/bangumi\/play\/ep(\d+)/)
const ss = url.match(/bangumi\/play\/ss(\d+)/)
const space = url.match(/space\.bilibili\.com\/(\d+)/)
const live = url.match(/live\.bilibili\.com\/(\d+)/)
if (bv) target = 'lilite://video/' + bv[0]
else if (ep) target = 'lilite://bangumi/ep' + ep[1]
else if (ss) target = 'lilite://bangumi/ss' + ss[1]
else if (space) target = 'lilite://space/' + space[1]
else if (live) target = 'lilite://live/' + live[1]
else if (url.includes('live.bilibili.com')) target = 'lilite://live/home'
else target = 'lilite://home'
if (target) {
  $done({ response: { status: 302, headers: { Location: target } } })
} else {
  $done({})
}
