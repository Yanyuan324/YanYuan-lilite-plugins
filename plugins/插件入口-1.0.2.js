// ==LiLite==
// @id          org.yanyuan.plugin-tab
// @name        插件入口
// @version     1.0.2
// @description 「我的」里加插件入口，一键跳插件管理更新卸载。
// @icon        puzzlepiece.extension.fill purple
// @author      衍远
// ==/LiLite==

const routes = [
  ['打开插件管理', 'lilite://plugins'],
  ['打开插件市场', 'lilite://plugin-market'],
  ['打开设置里的插件', 'lilite://settings/plugins'],
]

lilite.page('插件', () => [
  { header: '插件', note: '点下面按钮跳插件管理。哪个能打开告诉小远，下一版只留那个。' },
  ...routes.map(([title, url]) => ({
    title,
    value: '打开',
    symbol: 'puzzlepiece.extension.fill',
    action: () => lilite.open(url),
  })),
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
], { entry: 'mine', symbol: 'puzzlepiece.extension.fill', color: 'purple' })
