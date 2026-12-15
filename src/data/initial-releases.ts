import type { ReleaseEntry } from '../types/changelog';

/**
 * 网站内置的初始更新日志数据
 * NOTE: 仅保留 New Team PVP Balanced CN 自身版本更新记录；
 * 「首页」完整展示每版总览，「基础 / 结社 / 地图 / 行业」四个独立板块自动从版本记录中按模块拆分展示。
 */
export const INITIAL_RELEASES: ReleaseEntry[] = [
  {
    id: 'rel-v1-0-1',
    version: 'v1.0.1',
    date: '2026-12-15',
    title: 'New Team PVP Balanced CN 更新 · 全结社 100% 触发、马其顿/阿兹特克调整与竖向大陆纷乱特别版融合',
    summary:
      '模组正式更名为「New Team PVP Balanced CN（4合一整合包）」，将全部秘密结社调整为四途径 100% 必触发，重做马其顿与阿兹特克蹴球场机制，并零冲突融合「竖向大陆——纷乱特别版」（特别致谢作者 Winny）。',
    module: 'all-in-one',
    isPinned: true,
    changes: [
      {
        id: 'chg-v1-0-1-1',
        type: 'changed',
        module: 'all-in-one',
        target: '模组更名与致谢名单',
        content:
          '模组正式更名为「New Team PVP Balanced CN 1.01（4合一整合包）」，采用金色高亮标题样式，完善四分包复用说明（基础 4.86 / 结社 3.93 / 行业 1.01 / 地图 4.61）与「竖向大陆——纷乱特别版」（3822412809）说明，并在本体与网站致敬名单中正式致谢地图原作者 Winny。',
      },
      {
        id: 'chg-v1-0-1-8',
        type: 'added',
        module: 'all-in-one',
        target: '游戏内更新日志官网入口',
        content:
          '新增联机准备房间右侧宣传海报卡片、准备房间「游戏概况」顶行官网标识，以及局内左上角发射栏专属「TP」圆形图标按钮（左键弹出海报、右键直达 Steam 浏览器打开 https://maoka.top），零冲突且不影响联机同步。',
      },
      {
        id: 'chg-v1-0-1-2',
        type: 'balanced',
        module: 'secret-societies',
        target: '秘密结社触发机制',
        content:
          '全部秘密结社调整为四途径全触发（清除蛮族营地、探索部落村庄、发现自然奇观、向城邦派遣使者），且所有玩家均为 100% 必触发。',
      },
      {
        id: 'chg-v1-0-1-3',
        type: 'added',
        module: 'base',
        target: '马其顿 · 希腊文化融合',
        content:
          '保留原有征服城市触发尤里卡/鼓舞；新增建造军营与剧院广场区域时 +25% 生产力。',
      },
      {
        id: 'chg-v1-0-1-4',
        type: 'balanced',
        module: 'base',
        target: '亚历山大 · 直至世界尽头',
        content:
          '移除原「解锁雇佣兵后大将军点数 +35%、解锁民族主义后 +50%」；改为近战与重骑兵单位在攻击相同兵种目标时 +2 战斗力，且解锁「军事传统」市政后额外获得 +20% 大将军点数（不含项目提供的大将军点数）。',
      },
      {
        id: 'chg-v1-0-1-5',
        type: 'balanced',
        module: 'base',
        target: '阿兹特克 · 蹴球场',
        content:
          '调整为竞技场的半价建筑（标准造价 75 / 联机 37），辐射范围改为 6 个单元格内所有市中心（每城仅生效 1 次）；文化值产出由 +3 调整为 +2，宜居度由 2 点调整为 1 点，移除大将军点数；保留 +2 信仰值与「保护地球」后 +1 旅游业绩。',
      },
      {
        id: 'chg-v1-0-1-6',
        type: 'added',
        module: 'map',
        target: '竖向大陆——纷乱特别版（致谢作者：Winny）',
        content:
          '独立目录与前缀隔离融合创意工坊地图「Team PVP 竖向大陆——纷乱特别版」（ID: 3822412809，特别致谢原作者 Winny），与原地图 4.61 零冲突共存：各个大陆面积相同，文明享有奢侈与加成资源数量保底，冻土文明出生点附近自动生成冻土，海洋文明更靠近南北两端海岸，礁石与海洋奢侈资源分布更均匀，战狂文明更容易分配至前排。',
      },
      {
        id: 'chg-v1-0-1-7',
        type: 'added',
        module: 'map',
        target: '竖向大陆专属建房选项',
        content:
          '选择「竖向大陆纷乱特别版」时，支持 2~18 人全地图尺寸（决斗至最大 18 人）、地图宽度调整（-4 至 +4，自由控制出生地拥挤度）、自动道路等级（无道路 / 远古至现代道路 / 铁路）、山脉与战略资源档位，以及随机 / 东西 / 南北组队出生点分布。',
      },
    ],
    comparisons: [
      {
        id: 'cmp-v1-0-1-alexander',
        title: '亚历山大 · 马其顿',
        caption: '希腊文化融合新增军营/剧院 +25% 生产力；直至世界尽头重做为同兵种进攻 +2 战斗力与军事传统 +20% 大将军点数',
        beforeImage: './images/v1.0.1/alexander-before.jpg',
        afterImage: './images/v1.0.1/alexander-after.jpg',
        beforeLabel: '改动前',
        afterLabel: '改动后',
        afterChangeId: 'chg-v1-0-1-4',
      },
      {
        id: 'cmp-v1-0-1-montezuma',
        title: '蒙特祖玛 · 阿兹特克',
        caption: '蹴球场调整为半价建筑且辐射范围 6 环；文化改为 +2、宜居度改为 1 点、移除大将军点数',
        beforeImage: './images/v1.0.1/montezuma-before.jpg',
        afterImage: './images/v1.0.1/montezuma-after.jpg',
        beforeLabel: '改动前',
        afterLabel: '改动后',
        afterChangeId: 'chg-v1-0-1-5',
      },
    ],
  },
  {
    id: 'rel-v1-0-0',
    version: 'v1.0.0',
    date: '2026-12-14',
    title: '四合一整合包首发 · 自动开启垄断模式与造船厂显示修复',
    summary:
      '完成基础 4.86、结社 3.93、行业 1.01 与地图 4.61 的单一模组本地整合，补齐自动勾选垄断模式配置并修复科技树「批量生产」不显示造船厂的问题。',
    module: 'all-in-one',
    changes: [
      {
        id: 'chg-v1-0-0-1',
        type: 'added',
        module: 'all-in-one',
        target: '四合一整合架构',
        content:
          '将 Team PVP Balanced 基础 4.86、结社 3.93、行业 1.01 与地图 4.61 整合为独立模组（GUID: c9e4b71a-3d82-4f5c-a610-7b2e94d8f305），按子目录隔离全部同名文件并分配唯一 Action ID。',
      },
      {
        id: 'chg-v1-0-0-2',
        type: 'added',
        module: 'monopolies',
        target: '垄断与公司模式',
        content:
          '新增前端配置 Monopolies/Config/GameConfig_MONOPOLIES.xml，启用整合包后建房默认自动勾选「垄断与公司模式」，与默认开启「秘密结社模式」保持一致。',
      },
      {
        id: 'chg-v1-0-0-3',
        type: 'fixed',
        module: 'secret-societies',
        target: '批量生产 · 造船厂',
        content:
          '新增局内 UI 加载修复脚本 TechAndCivicUnlockables_TeamPVP_SS.lua，解决原结社模组中「镀金船厂」替换造船厂条目后，导致科技树「批量生产」节点缺失「造船厂」图标显示的问题。',
      },
      {
        id: 'chg-v1-0-0-4',
        type: 'fixed',
        module: 'all-in-one',
        target: '美术与清单清理',
        content:
          '修复 SecretSocieties/Buildings.artdef 首行异常符号，移除指向缺失 .dep 文件的无效 UpdateArt 引用，确保数据库与加载日志零报错。',
      },
      {
        id: 'chg-v1-0-0-5',
        type: 'changed',
        module: 'all-in-one',
        target: '加载顺序与兼容',
        content:
          '完整保留原 4 个模组的 LoadOrder 优先级及维京 DLC 条件（DLC_Vikings_Content）；启用本整合包时请关闭原 4 个分包，切勿同时启用。',
      },
    ],
  },
];
