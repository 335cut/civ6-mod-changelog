import type {
  MapReplayCityEvent,
  MapReplayCityState,
  MapReplayCombatEvent,
  MapReplayDistrict,
  MapReplayEmpireSnapshot,
  MapReplayGreatPerson,
  MapReplayLuxury,
  MapReplayStrategic,
  MapReplayTerritoryFrame,
  MapReplayUnitTrack,
  MapReplayWonder,
  MatchDetailItem,
  MatchMapReplay,
  StatsGroup,
} from '../types/match-stats';

/**
 * 为模拟演示战报生成逼真的竖向大陆 2D 战术复盘地图（54×38 六边形底图 + 奢侈 + 坐城路线 + 领土演变 + 破城与 PVP 交火热点）
 */
function buildDemoVerticalContinentReplay(
  playerCount: number,
  maxTurn: number
): MatchMapReplay {
  const w = 54;
  const h = 38;

  // 确定性伪随机噪声，保证每次刷新演示地图一致
  const hash = (x: number, y: number, salt: number) => {
    const v = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
    return v - Math.floor(v);
  };

  // 1. 生成竖向大陆地形网格
  const cells: string[] = new Array<string>(w * h).fill('O');
  for (let y = 0; y < h; y += 1) {
    const edgeWaveL = Math.round(Math.sin(y * 0.34) * 2.2 + (hash(1, y, 3) - 0.5) * 2);
    const edgeWaveR = Math.round(Math.cos(y * 0.29) * 2.2 + (hash(2, y, 5) - 0.5) * 2);
    const leftEdge = 11 + edgeWaveL;
    const rightEdge = 42 + edgeWaveR;
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x;
      const inLat = y >= 2 && y <= h - 3;
      const isLand = inLat && x >= leftEdge && x <= rightEdge;
      if (!isLand) {
        if (y === 0 || y === h - 1) {
          cells[idx] = hash(x, y, 1) > 0.55 ? 'I' : 'O';
        } else if (
          inLat &&
          (x === leftEdge - 1 || x === leftEdge - 2 || x === rightEdge + 1 || x === rightEdge + 2)
        ) {
          cells[idx] = 'C';
        } else if (
          (x === 5 || x === 6 || x === 47 || x === 48) &&
          Math.abs(y - 19) < 7 &&
          hash(x, y, 9) > 0.62
        ) {
          cells[idx] = 'C';
        } else {
          cells[idx] = 'O';
        }
        continue;
      }

      // 陆地按纬度与地形带划分
      const n1 = hash(x, y, 11);
      const n2 = hash(x, y, 23);
      if (y <= 3 || y >= h - 4) {
        cells[idx] = n1 > 0.65 ? 't' : 'T';
      } else if (
        Math.abs(x - 26.5) < 2.2 &&
        Math.abs(y - 19) > 3 &&
        Math.abs(y - 19) < 11 &&
        n1 > 0.62
      ) {
        cells[idx] = 'M';
      } else if (Math.abs(y - 19) < 4 && n1 > 0.68) {
        cells[idx] = n2 > 0.5 ? 'J' : 'P';
      } else if (Math.abs(y - 11) < 3 && x > 28 && n1 > 0.62) {
        cells[idx] = n2 > 0.5 ? 'd' : 'D';
      } else if (n1 > 0.78) {
        cells[idx] = 'F';
      } else if (n1 > 0.64) {
        cells[idx] = n2 > 0.5 ? 'g' : 'p';
      } else if (n1 < 0.06) {
        cells[idx] = 'Z';
      } else {
        cells[idx] = n2 > 0.45 ? 'G' : 'P';
      }
    }
  }
  // 2 处自然奇观
  cells[27 * w + 21] = 'W';
  cells[11 * w + 33] = 'W';

  // RLE 编码
  let rle = '';
  let prev = cells[0];
  let run = 1;
  for (let i = 1; i < cells.length; i += 1) {
    if (cells[i] === prev) {
      run += 1;
    } else {
      rle += run > 1 ? `${prev}${run}` : prev;
      prev = cells[i];
      run = 1;
    }
  }
  rle += run > 1 ? `${prev}${run}` : prev;

  // 2. 奢侈资源分布
  const luxNames = [
    '玉石',
    '丝绸',
    '香料',
    '象牙',
    '钻石',
    '葡萄酒',
    '茶叶',
    '水银',
    '琥珀',
    '棉花',
  ];
  const lux: MapReplayLuxury[] = [];
  for (let y = 5; y <= h - 6; y += 3) {
    for (let x = 14; x <= 39; x += 5) {
      const code = cells[y * w + x];
      if (code !== 'O' && code !== 'C' && code !== 'M' && hash(x, y, 41) > 0.45) {
        lux.push({
          x,
          y,
          n: luxNames[(x + y) % luxNames.length],
        });
      }
    }
  }

  // 3. 队 1（北半大陆）vs 队 2（南半大陆）出生点与坐城路线
  const presets8 = [
    { s: 1, x: 24, y: 23, cap: '佩拉', exp: [[26, 21, '安菲波利斯', 18], [21, 22, '阿盖', 32], [29, 22, '皮德纳', 46]] },
    { s: 2, x: 18, y: 29, cap: '巴比伦', exp: [[15, 26, '尼普尔', 16], [22, 28, '西帕尔', 30], [18, 32, '博尔西帕', 44]] },
    { s: 3, x: 33, y: 24, cap: '特诺奇蒂特兰', exp: [[36, 22, '特斯科科', 20], [31, 27, '特拉科潘', 34], [38, 26, '阿茨卡波特萨尔科', 48]] },
    { s: 4, x: 30, y: 31, cap: '君士坦丁堡', exp: [[26, 32, '尼西亚', 19], [35, 31, '阿德里安堡', 35]] },
    { s: 5, x: 25, y: 15, cap: '布达', exp: [[28, 17, '埃斯泰尔戈姆', 18], [21, 16, '杰尔', 31], [24, 12, '佩奇', 45]] },
    { s: 6, x: 18, y: 10, cap: '圣彼得堡', exp: [[15, 13, '莫斯科', 17], [21, 8, '诺夫哥罗德', 32], [15, 7, '喀山', 46]] },
    { s: 7, x: 34, y: 14, cap: '巴黎', exp: [[37, 16, '里昂', 21], [32, 10, '鲁昂', 34], [38, 11, '波尔多', 47]] },
    { s: 8, x: 29, y: 7, cap: '罗马', exp: [[25, 6, '奥斯蒂亚', 19], [34, 6, '安提乌姆', 36]] },
  ] as const;

  const activePresets = presets8.slice(0, playerCount);
  const spawns = activePresets.map((p) => ({ s: p.s, x: p.x, y: p.y }));
  const cities: MapReplayCityEvent[] = [];

  for (const p of activePresets) {
    cities.push({ t: 1, k: 'f', s: p.s, x: p.x, y: p.y, n: p.cap, cap: true });
    for (const [ex, ey, ename, et] of p.exp) {
      if (et <= maxTurn) {
        cities.push({ t: et, k: 'f', s: p.s, x: ex, y: ey, n: ename });
      }
    }
  }
  // T62 前线破城易主高潮事件
  if (maxTurn >= 62 && playerCount >= 5) {
    cities.push({
      t: 62,
      k: 'c',
      s: 1,
      from: 5,
      x: 28,
      y: 17,
      n: '埃斯泰尔戈姆',
    });
  }
  cities.sort((a, b) => a.t - b.t);

  // 4. 按回合演进生成领土扩张 Diff 帧（每 10 回合扩散）
  const sampleTurns: number[] = [];
  for (let t = 1; t <= maxTurn; t = t === 1 ? 10 : t + 10) {
    sampleTurns.push(t);
  }
  if (sampleTurns[sampleTurns.length - 1] !== maxTurn) {
    sampleTurns.push(maxTurn);
  }

  const prevOwner = new Uint8Array(w * h);
  const frames: MapReplayTerritoryFrame[] = [];
  for (const t of sampleTurns) {
    const curOwner = new Uint8Array(w * h);
    const liveCitiesAtT = new Map<string, { x: number; y: number; s: number; age: number }>();
    for (const c of cities) {
      if (c.t > t) break;
      const key = `${c.x},${c.y}`;
      if (c.k === 'f') {
        liveCitiesAtT.set(key, { x: c.x, y: c.y, s: c.s, age: t - c.t });
      } else if (c.k === 'c') {
        const old = liveCitiesAtT.get(key);
        liveCitiesAtT.set(key, {
          x: c.x,
          y: c.y,
          s: c.s,
          age: old ? old.age : 15,
        });
      }
    }

    for (const c of liveCitiesAtT.values()) {
      const radius = c.age < 10 ? 1.6 : c.age < 28 ? 2.4 : 3.2;
      const rInt = Math.ceil(radius);
      for (let dy = -rInt; dy <= rInt; dy += 1) {
        for (let dx = -rInt; dx <= rInt; dx += 1) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const dist = Math.hypot(dx, dy * 0.92);
          if (dist <= radius && cells[ny * w + nx] !== 'O') {
            const idx = ny * w + nx;
            if (curOwner[idx] === 0 || dist < 1.7) {
              curOwner[idx] = c.s;
            }
          }
        }
      }
    }

    const diff: number[] = [];
    for (let idx = 0; idx < w * h; idx += 1) {
      if (curOwner[idx] !== prevOwner[idx]) {
        prevOwner[idx] = curOwner[idx];
        diff.push(idx, curOwner[idx]);
      }
    }
    frames.push({ t, d: diff });
  }

  // 5. 生成中路与东西翼 PVP 交火与阵亡热点
  const combats: MapReplayCombatEvent[] = [];
  const battleSeeds: Array<[number, number, number, number, number, number, number, number, number]> = [
    [34, 25, 19, 25, 21, 1, 5, 42, 0],
    [36, 26, 18, 25, 20, 1, 5, 46, 5],
    [38, 26, 19, 26, 18, 5, 1, 45, 0],
    [42, 27, 18, 26, 20, 1, 5, 50, 5],
    [45, 34, 19, 34, 21, 3, 7, 48, 7],
    [47, 35, 18, 35, 20, 3, 7, 52, 0],
    [49, 27, 18, 27, 19, 1, 5, 54, 5],
    [51, 28, 18, 27, 19, 1, 5, 56, 0],
    [53, 28, 17, 27, 19, 1, 5, 58, 5],
    [55, 28, 17, 29, 19, 1, 5, 60, 1],
    [57, 27, 17, 27, 19, 1, 5, 62, 5],
    [59, 28, 17, 28, 19, 1, 5, 64, 5],
    [61, 28, 17, 27, 18, 1, 5, 66, 5],
    [64, 34, 17, 35, 19, 3, 7, 62, 7],
    [67, 26, 16, 27, 17, 1, 5, 65, 5],
    [70, 25, 16, 26, 17, 1, 5, 68, 0],
    [73, 25, 15, 26, 17, 1, 5, 70, 5],
    [76, 33, 15, 34, 17, 3, 7, 68, 7],
    [80, 25, 15, 25, 16, 2, 5, 74, 5],
    [84, 24, 15, 25, 16, 1, 5, 76, 5],
  ];
  for (const [t, x, y, ax, ay, a, d, str, kill] of battleSeeds) {
    if (t <= maxTurn && a <= playerCount && d <= playerCount) {
      combats.push({ t, x, y, ax, ay, a, d, str, kill: kill || undefined });
    }
  }

  // 6. 生成蜿蜒河流（稀疏边掩码 [plotIdx, mask]）
  const riv: number[] = [];
  const riverPaths: Array<Array<[number, number, number]>> = [
    [[23, 24, 1], [23, 23, 2], [24, 22, 1], [24, 21, 2], [25, 20, 1], [25, 19, 4], [24, 18, 2]],
    [[34, 25, 4], [33, 24, 2], [33, 23, 1], [34, 22, 2], [35, 21, 1], [36, 20, 2]],
    [[18, 14, 1], [18, 13, 2], [19, 12, 1], [19, 11, 2], [20, 10, 4], [19, 9, 2]],
    [[32, 13, 4], [31, 12, 2], [32, 11, 1], [32, 10, 2], [33, 9, 1]],
  ];
  for (const seg of riverPaths) {
    for (const [rx, ry, mask] of seg) {
      riv.push(ry * w + rx, mask);
    }
  }

  // 7. 部落村庄与城邦
  const huts: Array<[number, number, number]> = [
    [20, 25, 9],
    [28, 25, 12],
    [16, 22, 15],
    [37, 25, 14],
    [22, 19, 19],
    [32, 19, 22],
    [17, 16, 16],
    [36, 17, 18],
    [27, 11, 21],
    [20, 32, 0],
    [38, 8, 0],
    [13, 19, 0],
  ];
  const cs: MapReplayCityState[] = [
    { x: 14, y: 20, n: '日内瓦' },
    { x: 39, y: 19, n: '奥克兰' },
    { x: 26, y: 34, n: '波洛尼亚' },
    { x: 26, y: 4, n: '瓦莱塔' },
    { x: 15, y: 30, n: '库马西' },
    { x: 38, y: 9, n: '桑给巴尔' },
  ];

  // 8. 生成 CIVGG 标志性全员单位逐回合走位折线（Unit paths：侦察兵探路 + 开拓者迁徙 + 骑兵/近战前线推进 + 蛮族）
  const buildWalkPath = (
    startTurn: number,
    waypoints: ReadonlyArray<[number, number]>,
    stepEveryTurns = 2
  ): number[] => {
    const out: number[] = [];
    let t = startTurn;
    let [cx, cy] = waypoints[0];
    out.push(t, cx, cy);
    for (let wi = 1; wi < waypoints.length; wi += 1) {
      const [tx, ty] = waypoints[wi];
      let guard = 0;
      while ((cx !== tx || cy !== ty) && guard < 40 && t < maxTurn) {
        guard += 1;
        t = Math.min(maxTurn, t + stepEveryTurns);
        if (cx < tx) cx += 1;
        else if (cx > tx) cx -= 1;
        if (cy < ty) cy += 1;
        else if (cy > ty) cy -= 1;
        out.push(t, cx, cy);
      }
    }
    return out;
  };

  const units: MapReplayUnitTrack[] = [];
  for (const p of activePresets) {
    const isNorth = p.y > 19;
    const dirY = isNorth ? -1 : 1;
    // 开局初始棒子（近战）绕首都探路
    units.push({
      s: p.s,
      r: 'M',
      b: 1,
      e: 0,
      p: buildWalkPath(
        1,
        [
          [p.x, p.y],
          [Math.max(13, Math.min(40, p.x - 3)), Math.max(4, Math.min(34, p.y + dirY * 2))],
          [Math.max(13, Math.min(40, p.x + 2)), Math.max(4, Math.min(34, p.y + dirY * 4))],
          [Math.max(13, Math.min(40, p.x + 1)), Math.max(4, Math.min(34, p.y + dirY * 3))],
        ],
        2
      ),
    });
    // 早期侦察兵长距离拉线探图踩村庄（CIVGG 标志性蜿蜒路径）
    units.push({
      s: p.s,
      r: 'S',
      b: 4,
      e: 0,
      p: buildWalkPath(
        4,
        [
          [p.x, p.y],
          [Math.max(13, Math.min(40, p.x + (p.s % 2 === 0 ? -5 : 5))), Math.max(5, Math.min(33, p.y + dirY * 3))],
          [Math.max(13, Math.min(40, p.x + (p.s % 2 === 0 ? -3 : 4))), 19],
          [Math.max(13, Math.min(40, p.x + (p.s % 2 === 0 ? 4 : -4))), Math.max(6, Math.min(32, 19 + dirY * 2))],
        ],
        2
      ),
    });
    // 开拓者从首都走到 2 城 / 3 城坐标
    if (p.exp[0]) {
      const [ex, ey, , et] = p.exp[0];
      const startT = Math.max(8, et - 6);
      units.push({
        s: p.s,
        r: 'T',
        b: startT,
        e: et,
        p: buildWalkPath(startT, [[p.x, p.y], [ex, ey]], 1),
      });
    }
    // 建造者
    units.push({
      s: p.s,
      r: 'B',
      b: 14,
      e: 40,
      p: buildWalkPath(14, [[p.x, p.y], [p.x + 1, p.y], [p.x, p.y + dirY]], 3),
    });
    // 中期主力骑兵与远程前压中路战线（含前线接敌受损血量快照，便于直观验证地图 HP 血条）
    if (maxTurn >= 30) {
      units.push({
        s: p.s,
        r: 'C',
        b: 28,
        e: 0,
        p: buildWalkPath(
          28,
          [
            [p.x, p.y],
            [Math.round((p.x + 27) / 2), isNorth ? 21 : 17],
            [isNorth ? 28 : 26, isNorth ? 17 : 18],
          ],
          3
        ),
        hp:
          p.s === 1
            ? [42, 78, 55, 48, 66, 72]
            : p.s === 5
              ? [42, 62, 55, 28, 66, 34]
              : p.s === 3
                ? [45, 74, 64, 58]
                : undefined,
      });
      units.push({
        s: p.s,
        r: 'R',
        b: 32,
        e: 0,
        p: buildWalkPath(
          32,
          [
            [p.x, p.y],
            [Math.max(14, Math.min(39, p.x + (isNorth ? 1 : -1))), isNorth ? 20 : 18],
          ],
          3
        ),
        hp: p.s === 7 ? [47, 65, 64, 42] : undefined,
      });
    }
  }
  // 蛮族斥候与营地巡逻
  units.push(
    { s: 0, r: 'S', b: 3, e: 26, p: buildWalkPath(3, [[14, 24], [18, 23], [16, 20]], 2) },
    { s: 0, r: 'M', b: 6, e: 34, p: buildWalkPath(6, [[39, 15], [36, 16], [38, 13]], 3), hp: [18, 52] }
  );

  // 9. 战略资源（铁/马/硝石/煤）
  const stratSeeds: Array<[number, number, string, string]> = [
    [22, 24, 'Ho', '马'],
    [26, 23, 'Fe', '铁'],
    [16, 28, 'Fe', '铁'],
    [32, 26, 'Ho', '马'],
    [29, 30, 'Ni', '硝石'],
    [24, 17, 'Ho', '马'],
    [26, 14, 'Fe', '铁'],
    [19, 12, 'Fe', '铁'],
    [35, 13, 'Ho', '马'],
    [31, 8, 'Ni', '硝石'],
    [21, 20, 'Co', '煤'],
    [33, 18, 'Co', '煤'],
  ];
  const strat: MapReplayStrategic[] = stratSeeds.map(([x, y, k, n]) => ({
    x,
    y,
    k,
    n,
  }));

  // 10. 城墙等级（1远古 / 2中世纪 / 3文艺复兴）
  const walls: Record<string, number> = {};
  for (const p of activePresets) {
    walls[`${p.x},${p.y}`] = maxTurn >= 70 ? 2 : 1;
    if (p.exp[0]) {
      walls[`${p.exp[0][0]},${p.exp[0][1]}`] = p.s === 1 || p.s === 5 ? 3 : 1;
    }
  }

  // 11. 区域色块（学院/军营/商业/工业/圣地/剧院）
  const dists: MapReplayDistrict[] = [];
  const distTemplates: Array<[number, number, number, string, string]> = [
    [16, 1, 0, 'E', '军营'],
    [24, -1, 1, 'S', '学院'],
    [36, 0, -1, 'G', '商业中心'],
    [48, 1, -1, 'I', '工业区'],
  ];
  for (const p of activePresets) {
    const specialty =
      p.s === 2
        ? { k: 'S', n: '学院' }
        : p.s === 3
          ? { k: 'A', n: '蹴球场' }
          : p.s === 4 || p.s === 6
            ? { k: 'H', n: '圣地' }
            : p.s === 7
              ? { k: 'C', n: '剧院广场' }
              : { k: 'E', n: '军营' };
    distTemplates.forEach(([baseT, dx, dy, defK, defN], di) => {
      const t = baseT + (p.s % 3) * 2;
      if (t <= maxTurn) {
        const k = di === 0 ? specialty.k : defK;
        const n = di === 0 ? specialty.n : defN;
        dists.push({
          t,
          s: p.s,
          x: Math.max(12, Math.min(41, p.x + dx)),
          y: Math.max(3, Math.min(34, p.y + dy)),
          k,
          n,
        });
      }
    });
  }
  dists.sort((a, b) => a.t - b.t);

  // 12. 世界奇观与伟人招募史
  const wonderSeeds: MapReplayWonder[] = [
    { t: 28, s: 2, x: 19, y: 29, n: '大浴场', city: '巴比伦' },
    { t: 36, s: 3, x: 34, y: 24, n: '神谕', city: '特诺奇蒂特兰' },
    { t: 44, s: 1, x: 25, y: 23, n: '兵马俑', city: '佩拉' },
    { t: 52, s: 6, x: 17, y: 10, n: '大教堂圣索菲亚', city: '圣彼得堡' },
    { t: 58, s: 4, x: 31, y: 31, n: '大竞技场', city: '君士坦丁堡' },
    { t: 68, s: 2, x: 16, y: 26, n: '紫禁城', city: '尼普尔' },
    { t: 74, s: 7, x: 33, y: 14, n: '基尔瓦基斯瓦尼', city: '巴黎' },
  ];
  const wonders = wonderSeeds.filter((wItem) => wItem.t <= maxTurn && wItem.s <= playerCount);

  const gpSeeds: MapReplayGreatPerson[] = [
    { t: 26, s: 1, cls: '大将军', n: '孙子' },
    { t: 31, s: 2, cls: '大科学家', n: '希帕提娅' },
    { t: 35, s: 6, cls: '大预言家', n: '孔子' },
    { t: 39, s: 4, cls: '大预言家', n: '老子' },
    { t: 43, s: 5, cls: '大将军', n: '布狄卡' },
    { t: 48, s: 3, cls: '大商业家', n: '张骞' },
    { t: 54, s: 2, cls: '大工程师', n: '毕昇' },
    { t: 60, s: 1, cls: '大将军', n: '埃尔·熙德' },
    { t: 66, s: 7, cls: '大作家', n: '荷马' },
    { t: 72, s: 2, cls: '大科学家', n: '艾萨克·牛顿' },
    { t: 79, s: 3, cls: '大工程师', n: '莱昂纳多·达·芬奇' },
  ];
  const gp = gpSeeds.filter((g) => g.t <= maxTurn && g.s <= playerCount);

  // 13. 全员多回合帝国体检快照（随时间演进：政体 / 挂卡 / 秘密结社 / 宗教 / 宗主国）
  const ssBySlot = [
    '猩红契约',
    '赫尔墨斯教团',
    '弥涅耳瓦夜枭',
    '虚空吟唱者',
    '猩红契约',
    '虚空吟唱者',
    '弥涅耳瓦夜枭',
    '弥涅耳瓦夜枭',
  ];
  const panBySlot = [
    '锻造之神',
    '神圣火花',
    '丰产仪式',
    '宗教定居点',
    '锻造之神',
    '极光之舞',
    '城市守护女神',
    '天空之神',
  ];
  const suzBySlot: string[][] = [
    ['瓦莱塔'],
    ['日内瓦', '波洛尼亚'],
    ['库马西'],
    ['奥克兰'],
    ['瓦莱塔'],
    ['波洛尼亚'],
    ['桑给巴尔'],
    ['奥克兰'],
  ];

  const empireTurns = [1, 25, 50, maxTurn].filter(
    (t, idx, arr) => t <= maxTurn && arr.indexOf(t) === idx
  );
  const empires: MapReplayEmpireSnapshot[] = empireTurns.map((t) => ({
    t,
    p: activePresets.map((p) => {
      const idx = p.s - 1;
      const isEarly = t < 25;
      const isMid = t >= 25 && t < 50;
      const isFrontline = p.s === 1 || p.s === 5;
      const gov = isEarly
        ? '酋邦'
        : isMid
          ? isFrontline
            ? '寡头政治'
            : '古典共和'
          : isFrontline
            ? '君主制'
            : '商业共和';
      const pol = isEarly
        ? ['纪律', '城市规划']
        : isMid
          ? isFrontline
            ? ['斯巴达教育', '演习', '殖民', '魅力型领袖']
            : ['自然哲学', '殖民', '商队旅馆', '文学传统']
          : isFrontline
            ? ['骑士精神', '职业军队', '征兵', '封建契约', '理智主义']
            : ['理智主义', '工匠', '自由市场', '马基雅维利主义', '三角形贸易'];
      const mil = Math.round(
        (isFrontline ? 38 : 26) + (t / maxTurn) * (isFrontline ? 720 : 440) + (p.s % 3) * 18
      );
      const gold =
        p.s === 5 && t === 50
          ? -14.5
          : Number(((isEarly ? 5 : isMid ? 28 : 96) + (p.s % 4) * 14.5).toFixed(1));
      const faith = Number(
        ((p.s === 4 || p.s === 6 ? 18 : 4) * (t / 25 + 0.5)).toFixed(1)
      );
      return {
        s: p.s,
        gov,
        pol,
        pan: t >= 15 ? panBySlot[idx] : undefined,
        rel: t >= 35 && (p.s === 4 || p.s === 6) ? (p.s === 4 ? '东正教' : '新教') : undefined,
        ss: t >= 20 ? ssBySlot[idx] : undefined,
        suz: t >= 35 ? suzBySlot[idx] : [],
        mil,
        gold,
        faith,
      };
    }),
  }));

  return {
    w,
    h,
    t: rle,
    riv,
    huts,
    cs,
    lux,
    strat,
    spawns,
    cities,
    walls,
    dists,
    wonders,
    gp,
    frames,
    combats,
    units,
    empires,
  };
}

/**
 * 演示体验用多群车队战报（仅当用户手动点击「体验模拟群车数据」或在未绑定 D1 时供预览，绝不污染真实云端数据库）
 */
export const DEMO_STATS_GROUPS: StatsGroup[] = [
  {
    id: 'demo-main-4v4',
    name: '主群 4v4 竞技车',
    description: '晚间固定 4v4 组队平衡房，启用 New Team PVP Balanced CN 整合包。',
    createdAt: '2026-12-10T12:00:00.000Z',
    matchCount: 1,
    lastMatchAt: '2026-12-15T12:30:00.000Z',
  },
  {
    id: 'demo-weekend-vc',
    name: '周末纷乱大陆群',
    description: '周末 3v3 / 4v4 竖向大陆纷乱特别版实战车队。',
    createdAt: '2026-12-12T12:00:00.000Z',
    matchCount: 1,
    lastMatchAt: '2026-12-16T11:00:00.000Z',
  },
];

const TURNS_90 = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90];
const TURNS_75 = [1, 10, 20, 30, 40, 50, 60, 70, 75];

export const DEMO_MATCH_DETAILS: MatchDetailItem[] = [
  {
    id: 'demo-match-20261216-vc',
    groupId: 'demo-weekend-vc',
    groupName: '周末纷乱大陆群',
    title: '4v4 竖向大陆纷乱特别版 · 午后激战（T90 GG）',
    startedAt: '2026-12-16T05:30:00.000Z',
    endedAt: '2026-12-16T08:45:00.000Z',
    durationMinutes: 195,
    totalTurns: 90,
    mapScript: '竖向大陆——纷乱特别版',
    gameSpeed: '联机速度',
    winningTeam: 1,
    victoryType: 'gg',
    modCount: 3,
    mods: [
      {
        id: '3856508514',
        name: 'New Team PVP Balanced CN 1.01（4合一整合包）',
        version: '1.0.1',
      },
      {
        id: '3804214074',
        name: 'Team PVP Toolkits（联机工具箱）',
        version: '2.4.4',
      },
      {
        id: '1617282434',
        name: 'Better Balanced Starts / UI Pack',
        version: '2.0',
      },
    ],
    uploadedBy: '蛋壳（演示）',
    notes: '【模拟示例战报】队 1 马其顿前排 T55 突破防线，后排巴比伦 T80 工业爆发，T90 队 2 公屏 GG。',
    turns: TURNS_90,
    replay: buildDemoVerticalContinentReplay(8, 90),
    curves: {
      '1': {
        sci: [2, 8, 16, 28, 46, 72, 108, 152, 204, 248],
        cul: [2, 6, 14, 24, 38, 58, 86, 122, 160, 196],
        food: [6, 18, 34, 56, 84, 118, 156, 198, 236, 272],
        prod: [5, 16, 32, 58, 94, 146, 208, 278, 346, 412],
        mil: [24, 62, 128, 245, 390, 560, 742, 880, 965, 1040],
        gold: [5, 12, 24, 18, 8, 32, 64, 98, 132, 164],
        faith: [0, 2, 4, 8, 12, 16, 22, 28, 34, 42],
      },
      '2': {
        sci: [3, 12, 26, 48, 82, 134, 206, 294, 388, 462],
        cul: [2, 7, 15, 28, 44, 68, 98, 134, 172, 212],
        food: [6, 20, 38, 66, 102, 144, 192, 244, 296, 342],
        prod: [5, 14, 28, 50, 82, 126, 184, 252, 318, 378],
        mil: [20, 48, 92, 160, 250, 348, 460, 590, 695, 760],
        gold: [5, 14, 30, 52, 78, 112, 156, 204, 248, 292],
        faith: [0, 3, 6, 10, 16, 24, 32, 40, 48, 56],
      },
      '3': {
        sci: [2, 7, 15, 26, 42, 66, 98, 138, 182, 224],
        cul: [3, 10, 22, 40, 66, 102, 148, 204, 262, 318],
        food: [7, 22, 44, 74, 110, 152, 198, 248, 294, 336],
        prod: [5, 15, 30, 52, 84, 124, 172, 228, 286, 340],
        mil: [28, 72, 140, 225, 340, 465, 590, 710, 805, 868],
        gold: [5, 11, 22, 38, 56, 84, 118, 154, 192, 226],
        faith: [0, 2, 5, 10, 16, 22, 30, 38, 46, 52],
      },
      '4': {
        sci: [2, 8, 17, 30, 50, 78, 116, 162, 214, 264],
        cul: [2, 8, 16, 30, 48, 74, 108, 148, 194, 238],
        food: [6, 19, 36, 62, 94, 132, 176, 224, 270, 312],
        prod: [5, 14, 28, 48, 78, 118, 168, 226, 284, 338],
        mil: [20, 50, 98, 185, 298, 430, 565, 680, 760, 810],
        gold: [5, 12, 26, 44, 68, 96, 130, 168, 206, 240],
        faith: [2, 12, 28, 52, 84, 126, 178, 236, 292, 348],
      },
      '5': {
        sci: [2, 8, 16, 27, 44, 66, 92, 118, 144, 162],
        cul: [2, 7, 14, 24, 38, 56, 78, 102, 124, 142],
        food: [6, 18, 35, 58, 86, 114, 142, 168, 186, 198],
        prod: [5, 15, 30, 54, 88, 132, 176, 216, 248, 274],
        mil: [24, 66, 142, 260, 385, 455, 380, 325, 290, 245],
        gold: [5, 10, 18, 4, -14.5, -8.2, 6, 18, 24, 12],
        faith: [0, 2, 4, 8, 12, 16, 20, 24, 26, 28],
      },
      '6': {
        sci: [2, 9, 19, 34, 58, 92, 134, 178, 222, 256],
        cul: [2, 8, 18, 34, 56, 86, 124, 166, 208, 244],
        food: [6, 20, 40, 68, 100, 138, 176, 214, 248, 276],
        prod: [5, 14, 28, 48, 78, 116, 158, 202, 242, 280],
        mil: [20, 46, 88, 152, 236, 320, 398, 465, 512, 540],
        gold: [5, 13, 28, 48, 72, 100, 132, 164, 192, 214],
        faith: [4, 18, 42, 76, 118, 168, 224, 282, 336, 384],
      },
      '7': {
        sci: [2, 7, 15, 25, 42, 68, 98, 132, 168, 196],
        cul: [2, 6, 14, 26, 44, 68, 98, 132, 166, 198],
        food: [6, 18, 36, 60, 90, 124, 160, 196, 228, 254],
        prod: [5, 14, 28, 48, 76, 112, 154, 196, 234, 268],
        mil: [20, 48, 90, 160, 248, 340, 412, 460, 495, 515],
        gold: [5, 11, 24, 40, 62, 88, 114, 142, 168, 188],
        faith: [0, 3, 7, 12, 18, 26, 34, 42, 50, 58],
      },
      '8': {
        sci: [2, 8, 16, 28, 46, 72, 104, 142, 180, 212],
        cul: [2, 7, 16, 28, 46, 72, 104, 142, 178, 210],
        food: [6, 18, 34, 58, 88, 122, 158, 194, 226, 252],
        prod: [5, 15, 29, 50, 80, 118, 160, 204, 246, 282],
        mil: [22, 54, 108, 196, 304, 418, 510, 568, 605, 628],
        gold: [5, 13, 28, 46, 68, 94, 124, 152, 178, 204],
        faith: [0, 2, 5, 9, 14, 20, 26, 32, 38, 44],
      },
    },
    players: [
      {
        slot: 1,
        networkId: '76561199060297457',
        playerName: 'Exp（蛋壳）',
        team: 1,
        isWinner: true,
        civType: 'CIVILIZATION_MACEDON',
        civName: '马其顿',
        leaderType: 'LEADER_ALEXANDER',
        leaderName: '亚历山大',
        killsCount: 28,
        deathsCount: 11,
        killStrength: 1580,
        deathStrength: 620,
        kdRatio: 2.55,
        luxuriesUnique: 8,
        luxuriesTotal: 14,
        finalScience: 248,
        finalCulture: 196,
        finalFood: 272,
        finalProduction: 412,
        finalCities: 12,
        finalPopulation: 94,
        finalScore: 842,
      },
      {
        slot: 2,
        networkId: '76561199018385951',
        playerName: 'Winny',
        team: 1,
        isWinner: true,
        civType: 'CIVILIZATION_BABYLON_STK',
        civName: '巴比伦',
        leaderType: 'LEADER_HAMMURABI',
        leaderName: '汉谟拉比',
        killsCount: 16,
        deathsCount: 9,
        killStrength: 940,
        deathStrength: 510,
        kdRatio: 1.84,
        luxuriesUnique: 9,
        luxuriesTotal: 17,
        finalScience: 462,
        finalCulture: 212,
        finalFood: 342,
        finalProduction: 378,
        finalCities: 13,
        finalPopulation: 108,
        finalScore: 916,
      },
      {
        slot: 3,
        networkId: '76561198000010003',
        playerName: '老王（示例）',
        team: 1,
        isWinner: true,
        civType: 'CIVILIZATION_AZTEC',
        civName: '阿兹特克',
        leaderType: 'LEADER_MONTEZUMA',
        leaderName: '蒙特祖玛',
        killsCount: 19,
        deathsCount: 12,
        killStrength: 1020,
        deathStrength: 640,
        kdRatio: 1.59,
        luxuriesUnique: 11,
        luxuriesTotal: 19,
        finalScience: 224,
        finalCulture: 318,
        finalFood: 336,
        finalProduction: 340,
        finalCities: 11,
        finalPopulation: 98,
        finalScore: 810,
      },
      {
        slot: 4,
        networkId: '76561198000010004',
        playerName: '阿哲（示例）',
        team: 1,
        isWinner: true,
        civType: 'CIVILIZATION_BYZANTIUM',
        civName: '拜占庭',
        leaderType: 'LEADER_BASIL',
        leaderName: '巴西尔二世',
        killsCount: 14,
        deathsCount: 10,
        killStrength: 780,
        deathStrength: 540,
        kdRatio: 1.44,
        luxuriesUnique: 7,
        luxuriesTotal: 12,
        finalScience: 264,
        finalCulture: 238,
        finalFood: 312,
        finalProduction: 338,
        finalCities: 10,
        finalPopulation: 86,
        finalScore: 768,
      },
      {
        slot: 5,
        networkId: '76561198000010005',
        playerName: '青锋（示例）',
        team: 2,
        isWinner: false,
        civType: 'CIVILIZATION_HUNGARY',
        civName: '匈牙利',
        leaderType: 'LEADER_MATTHIAS_CORVINUS',
        leaderName: '马加什一世',
        killsCount: 15,
        deathsCount: 24,
        killStrength: 810,
        deathStrength: 1340,
        kdRatio: 0.6,
        luxuriesUnique: 6,
        luxuriesTotal: 9,
        finalScience: 162,
        finalCulture: 142,
        finalFood: 198,
        finalProduction: 274,
        finalCities: 8,
        finalPopulation: 64,
        finalScore: 584,
      },
      {
        slot: 6,
        networkId: '76561198000010006',
        playerName: '清风（示例）',
        team: 2,
        isWinner: false,
        civType: 'CIVILIZATION_RUSSIA',
        civName: '俄罗斯',
        leaderType: 'LEADER_PETER_GREAT',
        leaderName: '彼得',
        killsCount: 11,
        deathsCount: 14,
        killStrength: 620,
        deathStrength: 790,
        kdRatio: 0.78,
        luxuriesUnique: 7,
        luxuriesTotal: 13,
        finalScience: 256,
        finalCulture: 244,
        finalFood: 276,
        finalProduction: 280,
        finalCities: 10,
        finalPopulation: 78,
        finalScore: 695,
      },
      {
        slot: 7,
        networkId: '76561198000010007',
        playerName: '南风（示例）',
        team: 2,
        isWinner: false,
        civType: 'CIVILIZATION_FRANCE',
        civName: '法国',
        leaderType: 'LEADER_CATHERINE_DE_MEDICI',
        leaderName: '凯瑟琳（黑法）',
        killsCount: 9,
        deathsCount: 15,
        killStrength: 480,
        deathStrength: 840,
        kdRatio: 0.57,
        luxuriesUnique: 6,
        luxuriesTotal: 11,
        finalScience: 196,
        finalCulture: 198,
        finalFood: 254,
        finalProduction: 268,
        finalCities: 9,
        finalPopulation: 72,
        finalScore: 620,
      },
      {
        slot: 8,
        networkId: '76561198000010008',
        playerName: '墨白（示例）',
        team: 2,
        isWinner: false,
        civType: 'CIVILIZATION_ROME',
        civName: '罗马',
        leaderType: 'LEADER_TRAJAN',
        leaderName: '图拉真',
        killsCount: 12,
        deathsCount: 17,
        killStrength: 660,
        deathStrength: 920,
        kdRatio: 0.72,
        luxuriesUnique: 7,
        luxuriesTotal: 10,
        finalScience: 212,
        finalCulture: 210,
        finalFood: 252,
        finalProduction: 282,
        finalCities: 9,
        finalPopulation: 75,
        finalScore: 648,
      },
    ],
  },
  {
    id: 'demo-match-20261215-main',
    groupId: 'demo-main-4v4',
    groupName: '主群 4v4 竞技车',
    title: '3v3 盘古内海 · 晚间快车（T75 GG）',
    startedAt: '2026-12-15T12:30:00.000Z',
    endedAt: '2026-12-15T15:10:00.000Z',
    durationMinutes: 160,
    totalTurns: 75,
    mapScript: '盘古大陆（Team PVP 4.61）',
    gameSpeed: '联机速度',
    winningTeam: 2,
    victoryType: 'gg',
    modCount: 2,
    mods: [
      {
        id: '3856508514',
        name: 'New Team PVP Balanced CN 1.01（4合一整合包）',
        version: '1.0.1',
      },
      {
        id: '3804214074',
        name: 'Team PVP Toolkits（联机工具箱）',
        version: '2.4.4',
      },
    ],
    uploadedBy: '蛋壳（演示）',
    notes: '【模拟示例战报】队 2 阿兹特克半价蹴球场全图拉满宜居，T65 骑士潮压垮队 1 侧翼。',
    turns: TURNS_75,
    replay: buildDemoVerticalContinentReplay(6, 75),
    curves: {
      '1': {
        sci: [2, 8, 16, 30, 50, 78, 114, 152, 168],
        cul: [2, 7, 15, 28, 46, 70, 102, 134, 148],
        food: [6, 18, 36, 62, 92, 126, 162, 194, 210],
        prod: [5, 14, 28, 50, 82, 122, 168, 212, 232],
        mil: [22, 56, 110, 188, 280, 365, 430, 468, 455],
        gold: [5, 12, 24, 38, 54, 72, 88, 102, 110],
        faith: [0, 2, 5, 9, 14, 20, 26, 32, 36],
      },
      '2': {
        sci: [2, 9, 18, 34, 56, 86, 124, 164, 182],
        cul: [2, 8, 17, 32, 52, 80, 116, 152, 170],
        food: [6, 19, 38, 64, 96, 132, 170, 206, 224],
        prod: [5, 15, 30, 52, 84, 124, 172, 218, 240],
        mil: [20, 48, 92, 158, 234, 312, 388, 435, 448],
        gold: [5, 14, 28, 46, 66, 90, 114, 136, 148],
        faith: [4, 18, 40, 72, 112, 158, 210, 258, 282],
      },
      '3': {
        sci: [2, 7, 14, 25, 42, 64, 90, 118, 130],
        cul: [2, 6, 13, 24, 38, 56, 78, 102, 114],
        food: [6, 17, 32, 54, 80, 108, 136, 160, 172],
        prod: [5, 14, 28, 48, 76, 110, 146, 178, 192],
        mil: [20, 52, 102, 168, 224, 248, 210, 182, 160],
        gold: [5, 10, 16, 12, -6.5, 4, 16, 22, 18],
        faith: [0, 2, 4, 8, 12, 16, 20, 24, 26],
      },
      '4': {
        sci: [2, 9, 20, 38, 64, 102, 148, 202, 232],
        cul: [3, 10, 22, 42, 72, 112, 162, 218, 248],
        food: [7, 22, 44, 76, 114, 158, 208, 258, 284],
        prod: [5, 16, 34, 62, 102, 154, 216, 286, 326],
        mil: [28, 72, 148, 264, 412, 585, 740, 860, 920],
        gold: [5, 14, 30, 52, 80, 116, 158, 198, 224],
        faith: [0, 3, 7, 14, 22, 32, 44, 56, 62],
      },
      '5': {
        sci: [2, 8, 17, 32, 54, 86, 128, 178, 206],
        cul: [2, 7, 16, 30, 50, 78, 116, 158, 184],
        food: [6, 20, 40, 68, 104, 146, 192, 240, 266],
        prod: [5, 15, 32, 58, 96, 146, 206, 272, 308],
        mil: [24, 66, 134, 238, 372, 520, 665, 780, 845],
        gold: [5, 12, 24, 42, 64, 92, 124, 156, 178],
        faith: [0, 2, 5, 10, 16, 24, 32, 40, 46],
      },
      '6': {
        sci: [2, 8, 18, 34, 58, 92, 136, 188, 218],
        cul: [2, 8, 18, 34, 56, 88, 130, 176, 202],
        food: [6, 20, 40, 70, 106, 148, 196, 244, 270],
        prod: [5, 15, 30, 56, 92, 138, 194, 256, 290],
        mil: [20, 50, 98, 182, 292, 424, 548, 650, 705],
        gold: [5, 12, 26, 46, 70, 102, 138, 172, 196],
        faith: [2, 14, 32, 58, 96, 144, 198, 248, 276],
      },
    },
    players: [
      {
        slot: 1,
        networkId: '76561199060297457',
        playerName: 'Exp（蛋壳）',
        team: 1,
        isWinner: false,
        civType: 'CIVILIZATION_ROME',
        civName: '罗马',
        leaderType: 'LEADER_TRAJAN',
        leaderName: '图拉真',
        killsCount: 14,
        deathsCount: 16,
        killStrength: 720,
        deathStrength: 860,
        kdRatio: 0.84,
        luxuriesUnique: 7,
        luxuriesTotal: 11,
        finalScience: 168,
        finalCulture: 148,
        finalFood: 210,
        finalProduction: 232,
        finalCities: 9,
        finalPopulation: 70,
        finalScore: 590,
      },
      {
        slot: 2,
        networkId: '76561198000010004',
        playerName: '阿哲（示例）',
        team: 1,
        isWinner: false,
        civType: 'CIVILIZATION_RUSSIA',
        civName: '俄罗斯',
        leaderType: 'LEADER_PETER_GREAT',
        leaderName: '彼得',
        killsCount: 10,
        deathsCount: 13,
        killStrength: 510,
        deathStrength: 680,
        kdRatio: 0.75,
        luxuriesUnique: 6,
        luxuriesTotal: 10,
        finalScience: 182,
        finalCulture: 170,
        finalFood: 224,
        finalProduction: 240,
        finalCities: 9,
        finalPopulation: 74,
        finalScore: 612,
      },
      {
        slot: 3,
        networkId: '76561198000010005',
        playerName: '青锋（示例）',
        team: 1,
        isWinner: false,
        civType: 'CIVILIZATION_GERMANY',
        civName: '德国',
        leaderType: 'LEADER_BARBAROSSA',
        leaderName: '腓特烈·巴巴罗萨',
        killsCount: 8,
        deathsCount: 19,
        killStrength: 420,
        deathStrength: 980,
        kdRatio: 0.43,
        luxuriesUnique: 5,
        luxuriesTotal: 8,
        finalScience: 130,
        finalCulture: 114,
        finalFood: 172,
        finalProduction: 192,
        finalCities: 7,
        finalPopulation: 54,
        finalScore: 492,
      },
      {
        slot: 4,
        networkId: '76561199018385951',
        playerName: 'Winny',
        team: 2,
        isWinner: true,
        civType: 'CIVILIZATION_AZTEC',
        civName: '阿兹特克',
        leaderType: 'LEADER_MONTEZUMA',
        leaderName: '蒙特祖玛',
        killsCount: 22,
        deathsCount: 9,
        killStrength: 1210,
        deathStrength: 480,
        kdRatio: 2.52,
        luxuriesUnique: 12,
        luxuriesTotal: 21,
        finalScience: 232,
        finalCulture: 248,
        finalFood: 284,
        finalProduction: 326,
        finalCities: 11,
        finalPopulation: 96,
        finalScore: 786,
      },
      {
        slot: 5,
        networkId: '76561198000010003',
        playerName: '老王（示例）',
        team: 2,
        isWinner: true,
        civType: 'CIVILIZATION_MACEDON',
        civName: '马其顿',
        leaderType: 'LEADER_ALEXANDER',
        leaderName: '亚历山大',
        killsCount: 18,
        deathsCount: 10,
        killStrength: 980,
        deathStrength: 540,
        kdRatio: 1.81,
        luxuriesUnique: 8,
        luxuriesTotal: 14,
        finalScience: 206,
        finalCulture: 184,
        finalFood: 266,
        finalProduction: 308,
        finalCities: 10,
        finalPopulation: 86,
        finalScore: 734,
      },
      {
        slot: 6,
        networkId: '76561198000010006',
        playerName: '清风（示例）',
        team: 2,
        isWinner: true,
        civType: 'CIVILIZATION_BYZANTIUM',
        civName: '拜占庭',
        leaderType: 'LEADER_BASIL',
        leaderName: '巴西尔二世',
        killsCount: 15,
        deathsCount: 11,
        killStrength: 810,
        deathStrength: 590,
        kdRatio: 1.37,
        luxuriesUnique: 7,
        luxuriesTotal: 12,
        finalScience: 218,
        finalCulture: 202,
        finalFood: 270,
        finalProduction: 290,
        finalCities: 10,
        finalPopulation: 88,
        finalScore: 748,
      },
    ],
  },
];

/**
 * 供上传窗口「一键填入模拟 Mod 导出战报」测试使用
 */
export const SAMPLE_MOD_EXPORT_TEXT = `TPVP_MATCH_V1:${JSON.stringify({
  id: 'm-sample-test-01',
  startedAt: DEMO_MATCH_DETAILS[0].startedAt,
  endedAt: DEMO_MATCH_DETAILS[0].endedAt,
  durationMinutes: DEMO_MATCH_DETAILS[0].durationMinutes,
  totalTurns: DEMO_MATCH_DETAILS[0].totalTurns,
  mapScript: DEMO_MATCH_DETAILS[0].mapScript,
  gameSpeed: DEMO_MATCH_DETAILS[0].gameSpeed,
  winningTeam: DEMO_MATCH_DETAILS[0].winningTeam,
  victoryType: DEMO_MATCH_DETAILS[0].victoryType,
  mods: DEMO_MATCH_DETAILS[0].mods,
  turns: DEMO_MATCH_DETAILS[0].turns,
  curves: DEMO_MATCH_DETAILS[0].curves,
  players: DEMO_MATCH_DETAILS[0].players,
})}`;
