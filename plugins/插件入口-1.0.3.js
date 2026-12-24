// ==LiLite==
// @id          org.yanyuan.plugin-tab
// @name        插件入口
// @version     1.0.3
// @description 「我的」里加插件入口，一键跳插件管理更新卸载。
// @icon        puzzlepiece.extension.fill purple
// @author      衍远
// ==/LiLite==

const routes = [
  'lilite://plugin',
  'lilite://market',
  'lilite://plugins/market',
  'lilite://settings',
  'lilite://mine',
  'lilite://home',
]

lilite.page('插件', () => [
  { header: '插件', note: '挨个点，哪个有反应告诉小远。' },
  ...routes.map(url => ({
    title: url,
    value: '打开',
    symbol: 'puzzlepiece.extension.fill',
    action: () => lilite.open(url),
  })),
], { entry: 'mine', symbol: 'puzzlepiece.extension.fill', color: 'purple' })
