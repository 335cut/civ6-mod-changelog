import type { ReleaseEntry } from '../types/changelog';

/**
 * 网站内置的初始更新日志基线数据
 * NOTE: 当你在网页端完成增删改后，可通过「导入 / 导出 -> 导出网站源码数据」直接覆盖本文件并提交部署。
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
  {
    id: 'rel-base-4-86',
    version: '基础 4.86',
    date: '2026-12-14',
    title: '基础平衡基线 · 文明、奢侈资源、万神殿与文本全面优化',
    summary:
      '整合自工坊基础 4.86（3475004450），汇总近期 4 轮文明平衡调整、奢侈资源产出改动、万神殿增强及多处文明百科描述纠错。',
    module: 'base',
    changes: [
      {
        id: 'chg-base-1',
        type: 'balanced',
        module: 'base',
        target: '茶叶 / 盐',
        content:
          '茶叶产出由 +1 科技调整为 +1 生产力、+1 科技，关联地形由草原丘陵改为草原；盐产出由 +1 食物、+1 金币调整为 +1 食物、+1 生产力、+1 金币。',
      },
      {
        id: 'chg-base-2',
        type: 'balanced',
        module: 'base',
        target: '恩惠女神 / 丰稷女神',
        content:
          '恩惠女神由 +1 生产力增强为 +1 生产力、+1 金币；丰稷女神使熏香、珍珠、烟草、染料 +1 食物，改良后额外产出由 +2 金币增强为 +1 生产力、+2 金币。',
      },
      {
        id: 'chg-base-3',
        type: 'balanced',
        module: 'base',
        target: '主力军团 / 新波斯 / 格鲁吉亚',
        content:
          '主力军团战斗力由 17 调整为 14（与克里奥克蒂奇同费同力）；新波斯攻击满血单位 +3 战斗力，解锁「行政部门」后提升至 +4；格鲁吉亚新增开局自动激活「砌砖」科技尤里卡。',
      },
      {
        id: 'chg-base-4',
        type: 'balanced',
        module: 'base',
        target: '马其顿',
        content:
          '移除雇佣军解锁的击杀单位获取大将军点数；改为解锁「雇佣军」后获取大将军点数额外 +35%，解锁「民族主义」后提升至额外 +50%（文本已标注不含项目点数）。',
      },
      {
        id: 'chg-base-5',
        type: 'balanced',
        module: 'base',
        target: '瑞典',
        content:
          '修复建筑加速仅对 2 级建筑生效且不对炼金协会建筑生效的缺陷；学院与工业区区域及建筑加速由 45% 调整为 35%，现已正常对炼金建筑生效。',
      },
      {
        id: 'chg-base-6',
        type: 'balanced',
        module: 'base',
        target: '印尼 / 荷兰 / 凯撒',
        content:
          '印尼移除礁石无法为学院提供加成的限制，甘榜屋 +1 生产力前置由行政部门提前至「封建主义」；荷兰圩田 +1 生产力前置由公会提前至「行政部门」；凯撒解锁「封建主义」加成由 +2 升至 +3，解锁「人文主义」由 +3 升至 +4。',
      },
      {
        id: 'chg-base-7',
        type: 'balanced',
        module: 'base',
        target: '印加 / 拉美西斯二世',
        content:
          '印加水渠建造加速由 100% 升至 150%，侦查兵经验增益由 70% 升至 100%，山脉额外生产力由中世纪一次性 +2 调整为古典 +1 锤、中世纪再 +1 锤；拉二新增建造纪念碑时 +35% 生产力。',
      },
      {
        id: 'chg-base-8',
        type: 'balanced',
        module: 'base',
        target: '文武阿拉伯 / 波兰 / 文美',
        content:
          '文阿拉伯每回合 +1 大预言家点数前置由占星术提前至「法典」；武阿拉伯军营 +3 信仰并新增军营中每座建筑额外 +1 信仰；波兰纺织会馆造价由 120 锤降至 100 锤；文美新增雨林不降低单元格魅力（类巴西效果）。',
      },
      {
        id: 'chg-base-9',
        type: 'added',
        module: 'base',
        target: '荣誉系统',
        content: '新增炼金杯伟人荣誉记录条目。',
      },
      {
        id: 'chg-base-10',
        type: 'fixed',
        module: 'base',
        target: '百科与描述文本',
        content:
          '修复努比亚弓箭手基础战斗力、波斯庭院魅力、摩艾石像城邦描述不一致、码头战略资源类型、美国莽骑兵、欣盖缇、西班牙征服者等描述错误，并优化苏美尔金字塔、朝鲜书院与万神殿资源类型文案。',
      },
    ],
  },
  {
    id: 'rel-ss-3-93',
    version: '结社 3.93',
    date: '2026-12-14',
    title: '结社平衡基线 · 吸血鬼城堡重做与镀金建筑调整',
    summary:
      '整合自工坊结社 3.93（3475173328），重做吸血鬼城堡产出计算方式以根治联机视野重载，调整镀金船厂/镀金宝库造价与夜莺间谍上限。',
    module: 'secret-societies',
    changes: [
      {
        id: 'chg-ss-1',
        type: 'changed',
        module: 'secret-societies',
        target: '吸血鬼城堡重做',
        content:
          '限定吸血鬼城堡仅可建造于本国领土内，单元格产出恢复提供至首都；基础产出设为 +9 食物、+5 生产力，相邻每个丘陵、树林、雨林、牧场、采石场、种植园、营地、渔船、矿山、伐木场及任意奢侈/加成/战略资源均提供 +1 生产力；相邻有产出特色区域（学院/圣地/工业/商业/剧院/港口及对应特色区域）提供 +1 同类产出（金币为 +2）。',
      },
      {
        id: 'chg-ss-2',
        type: 'balanced',
        module: 'secret-societies',
        target: '吸血鬼晋升与蛮族',
        content:
          '3 级吸血鬼解锁可建城堡数由 1 座提升为 2 座（2 级共 1 座、3 级共 3 座、4 级共 4 座）；移除吸血鬼从阵亡蛮族处最多叠加 +10 战斗力的机制并修正对应文本。',
      },
      {
        id: 'chg-ss-3',
        type: 'balanced',
        module: 'secret-societies',
        target: '镀金船厂 / 镀金宝库',
        content:
          '镀金船厂按港口金币相邻加锤不再享受翻倍政策卡，造价调整为 250 锤，基础产出由 +1 食物调整为 +1 食物、+1 生产力；镀金宝库造价由 240 锤下调至 210 锤。',
      },
      {
        id: 'chg-ss-4',
        type: 'balanced',
        module: 'secret-societies',
        target: '夜莺 3 级',
        content: '夜莺结社 3 级晋升提供的间谍容量由 +2 下调为 +1。',
      },
      {
        id: 'chg-ss-5',
        type: 'fixed',
        module: 'secret-societies',
        target: '联机同步与默认开启',
        content:
          '修复原版不同玩家视角查看吸血鬼城堡收益不一致导致的联机重载缺陷；启用本模组时自动默认勾选「秘密结社模式」。',
      },
    ],
  },
  {
    id: 'rel-map-4-61',
    version: '地图 4.61',
    date: '2026-12-14',
    title: '地图平衡基线 · 出生点分布、战略双保底与地形补贴',
    summary:
      '整合自工坊地图 4.61（3344571433），完善 55 地图尺寸与冻土平衡、实现马铁双保底、一环 2-2 保底及西班牙异大陆判定修复。',
    module: 'map',
    changes: [
      {
        id: 'chg-map-1',
        type: 'balanced',
        module: 'map',
        target: '55 地图与南北冻土',
        content: '55 对战地图整体面积略微增大约 5%；优化南北两极冻土带尺寸，使南北冻土分布更加均衡。',
      },
      {
        id: 'chg-map-2',
        type: 'changed',
        module: 'map',
        target: '南北/东西前后排分布',
        content:
          '优化南北与东西分布逻辑并允许优先分配出生点的文明更靠近赤道（总范围不变），打破固定前排/后排固化；降低印加、美国、玛雅选择沿海出生的倾向。',
      },
      {
        id: 'chg-map-3',
        type: 'balanced',
        module: 'map',
        target: '战略资源双保底',
        content: '2~3 环战略资源保底逻辑由「马或铁各 50% 概率」升级为「马与铁双保底」。',
      },
      {
        id: 'chg-map-4',
        type: 'balanced',
        module: 'map',
        target: '海洋资源密度与补鱼',
        content:
          '海洋资源密度判定由「全部海洋资源计入」改为「仅海洋加成资源计入」；4~6 环触发补鱼的阈值由海洋资源小于 4 个调整为小于 5 个。',
      },
      {
        id: 'chg-map-5',
        type: 'added',
        module: 'map',
        target: '出生地地貌与一环 2-2 保底',
        content:
          '新增一环内必定保底 1 个 2 粮 2 锤或更优地块（不含冻土、沙漠、毛利等特殊文明，需地形允许）；雨林、森林及森林雨林混合文明地貌保底由 4 格提升至 5 格。',
      },
      {
        id: 'chg-map-6',
        type: 'fixed',
        module: 'map',
        target: '西班牙 / 山脉 / 森林补贴',
        content:
          '西班牙异大陆出生改为优先 2 环、其次 3 环，并修复误将海洋/浅海/湖泊判定为异大陆的漏洞；修复山脉文明无法在冻土和沙漠生成山脉、森林文明误补雨林及越南补贴失败的问题。',
      },
    ],
  },
  {
    id: 'rel-monopolies-1-01',
    version: '行业 1.01',
    date: '2026-12-14',
    title: '行业平衡基线 · 行业、公司与大亨产品收益重调',
    summary:
      '整合自工坊行业 1.01（2673025199），全面收紧垄断与公司模式的百分比收益曲线，防止中后期单城雪球滚得过快。',
    module: 'monopolies',
    changes: [
      {
        id: 'chg-mono-1',
        type: 'balanced',
        module: 'monopolies',
        target: '人口增长类',
        content: '行业城市人口增长调整为 +10%，公司调整为 +20%；对应产品（可可、盐、糖）为 +10%。',
      },
      {
        id: 'chg-mono-2',
        type: 'balanced',
        module: 'monopolies',
        target: '单位与建筑加速类',
        content:
          '军事单位、平民单位及建筑生产加速：行业统一调整为 +15%，公司统一调整为 +30%；对应产品（石膏、大理石、柑橘、棉花、象牙、烟草、鲸鱼、毛皮）统一为 +15%。',
      },
      {
        id: 'chg-mono-3',
        type: 'balanced',
        module: 'monopolies',
        target: '金币与信仰类',
        content:
          '金币产出：行业 +15%、公司 +30%、产品（钻石、玉、银、松露）+15%；信仰产出：行业 +20%、公司 +40%、产品（染料、熏香、珍珠）+20%。',
      },
      {
        id: 'chg-mono-4',
        type: 'balanced',
        module: 'monopolies',
        target: '科技与文化类',
        content:
          '科技与文化产出：行业统一调整为 +7%，公司统一调整为 +15%；对应产品（水银、茶叶、咖啡、丝绸、香料、葡萄酒）统一为 +7%。',
      },
    ],
  },
];
