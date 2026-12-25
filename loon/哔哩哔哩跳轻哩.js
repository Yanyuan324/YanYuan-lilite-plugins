const url = $request.url
const bv = url.match(/BV[0-9A-Za-z]+/)
const ep = url.match(/bangumi\/play\/ep(\d+)/)
let target = ''
if (bv) target = 'lilite://video/' + bv[0]
else if (ep) target = 'lilite://bangumi/ep' + ep[1]
if (target) {
  $done({ response: { status: 302, headers: { Location: target } } })
} else {
  $done({})
}
