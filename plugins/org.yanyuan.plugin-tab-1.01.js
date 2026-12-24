// ==LiLite==
// @id          org.yanyuan.plugin-tab
// @name        插件页签
// @version     1.01
// @description 首页频道栏加一个「插件」页签，「我的」里加插件入口，方便找插件和看更新。
// @icon        puzzlepiece.extension.fill purple
// @author      衍远
// ==/LiLite==

lilite.feed.tab('插件', async page => {
  const res = await lilite.bili.get('/x/web-interface/wbi/search/type', {
    search_type: 'video',
    keyword: '轻哩 LiLite 插件',
    page,
    page_size: 20,
  })
  const list = (res.data && res.data.result) || []
  return list.map(v => ({
    bvid: v.bvid,
    title: String(v.title || '').replace(/<[^>]+>/g, ''),
    cover: v.pic ? (v.pic.startsWith('http') ? v.pic : 'https:' + v.pic) : '',
    author: v.author || '',
    duration: v.duration || '',
    play: v.play || 0,
  })).filter(v => v.bvid && /轻哩|lilite/i.test(v.title + v.author))
})

lilite.page('插件', () => [
  { header: '插件', note: '底栏入口插件 API 做不到，这是最接近的放法：首页频道栏有「插件」页签，这里是快捷入口。' },
  {
    title: '衍远的轻哩源',
    value: '查看',
    symbol: 'shippingbox.fill',
    action: () => lilite.open('https://github.com/Yanyuan324/YanYuan-lilite-plugins'),
  },
  {
    title: '更新日志',
    value: '查看',
    symbol: 'list.bullet.rectangle.fill',
    action: () => lilite.open('https://github.com/Yanyuan324/YanYuan-lilite-plugins/blob/main/CHANGELOG.md'),
  },
  {
    title: '复制源地址',
    value: '复制',
    symbol: 'doc.on.doc.fill',
    action: () => {
      lilite.copy('https://raw.githubusercontent.com/Yanyuan324/YanYuan-lilite-plugins/main/index.json')
      lilite.toast('源地址已复制')
    },
  },
], { entry: 'mine', symbol: 'puzzlepiece.extension.fill', color: 'purple' })
