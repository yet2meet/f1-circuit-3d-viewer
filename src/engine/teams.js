// 2027 赛季车队（各赛道共用）
// 2027 赛季 11 支车队，按 2026 赛季车队积分榜年终最终排名分配（2027 赛季维修区车库顺序）：
//   卫冕冠军车队使用最靠近维修通道入口的车库，其余按名次依次排列（FIA / formula1.com 规则）。
//   2026 年终榜：1. Mercedes（736）、2. Ferrari（545）、3. Red Bull Racing（485）、4. McLaren（484）、
//   5. Racing Bulls（116）、6. Alpine（89）、7. Haas（32）、8. Audi（29）、9. Williams（16）、
//   10. Aston Martin（7）、11. Cadillac（0）。
// color 为各队常用的代表色；livery 为赛车涂装的主色 / 副色 / 点缀色（均为近似值，非官方色值）；
// pace 为相对速度系数（用于制造真实的追近与超车）；sponsors / drivers 为涂装贴花与车手元数据；
// logo 由 public/brand/manifest.json 提供（可选）。
export const TEAMS = [
  {
    id: 'mercedes', name: 'Mercedes', zh: '梅赛德斯', color: '#27f4d2', text: '#111111',
    livery: ['#1c1d21', '#c9ced4', '#27f4d2'],
    pace: 1.032,
    sponsors: { sidepod: 'PETRONAS', wing: 'INEOS', nose: 'AMD' },
    drivers: [
      { num: 63, code: 'RUS', helmet: ['#27f4d2', '#111418', '#ffffff'] },
      { num: 12, code: 'ANT', helmet: ['#18347a', '#27f4d2', '#ff2a3a'] },
    ],
  },
  {
    id: 'ferrari', name: 'Ferrari', zh: '法拉利', color: '#e8002d', text: '#ffffff',
    livery: ['#dc0000', '#f4f4f4', '#ffd800'],
    pace: 1.024,
    sponsors: { sidepod: 'HP', wing: 'SHELL', nose: 'SANTANDER' },
    drivers: [
      { num: 16, code: 'LEC', helmet: ['#e8002d', '#ffffff', '#ffd800'] },
      { num: 44, code: 'HAM', helmet: ['#ffdf00', '#9b26ff', '#e8002d'] },
    ],
  },
  {
    id: 'redbull', name: 'Red Bull Racing', zh: '红牛', color: '#3671c6', text: '#ffffff',
    livery: ['#1b2a4a', '#e10600', '#ffcc00'],
    pace: 1.020,
    sponsors: { sidepod: 'ORACLE', wing: 'HONDA', nose: 'BYBIT' },
    drivers: [
      { num: 3, code: 'VER', helmet: ['#f4f4f4', '#e10600', '#ffcc00'] },
      { num: 6, code: 'HAD', helmet: ['#1b2a4a', '#e10600', '#ffffff'] },
    ],
  },
  {
    id: 'mclaren', name: 'McLaren', zh: '迈凯伦', color: '#ff8000', text: '#111111',
    livery: ['#ff8000', '#1b1b1f', '#ff8000'],
    pace: 1.022,
    sponsors: { sidepod: 'OKX', wing: 'GOOGLE', nose: 'ANDROID' },
    drivers: [
      { num: 4, code: 'NOR', helmet: ['#d4ff00', '#1b1b1f', '#ff8000'] },
      { num: 81, code: 'PIA', helmet: ['#ff8000', '#142b6f', '#ffffff'] },
    ],
  },
  {
    id: 'racingbulls', name: 'Racing Bulls', zh: 'Racing Bulls', color: '#6692ff', text: '#ffffff',
    livery: ['#f4f5f7', '#1634cc', '#e10600'],
    pace: 1.000,
    sponsors: { sidepod: 'VISA', wing: 'CASH APP', nose: 'HUGO' },
    drivers: [
      { num: 41, code: 'LIN', helmet: ['#f4f5f7', '#e10600', '#d85c27'] },
      { num: 30, code: 'LAW', helmet: ['#1b1b1f', '#ff2f92', '#6692ff'] },
    ],
  },
  {
    id: 'alpine', name: 'Alpine', zh: 'Alpine', color: '#ff87bc', text: '#0a2a5c',
    livery: ['#0f3a8a', '#ff87bc', '#1b1b1f'],
    pace: 0.996,
    sponsors: { sidepod: 'BWT', wing: 'ENI', nose: 'CASTROL' },
    drivers: [
      { num: 10, code: 'GAS', helmet: ['#0f3a8a', '#ff87bc', '#ffffff'] },
      { num: 43, code: 'COL', helmet: ['#ff87bc', '#0f3a8a', '#24d2ff'] },
    ],
  },
  {
    id: 'haas', name: 'Haas', zh: '哈斯', color: '#b6babd', text: '#b0001e',
    livery: ['#f2f2f2', '#1b1b1f', '#e10600'],
    pace: 0.988,
    sponsors: { sidepod: 'MONEYGRAM', wing: 'TGR', nose: 'CHIPOTLE' },
    drivers: [
      { num: 50, code: 'CAM', helmet: ['#e10600', '#1b1b1f', '#ffffff'] },
      { num: 87, code: 'BEA', helmet: ['#1b1b1f', '#1c69d4', '#e10600'] },
    ],
  },
  {
    id: 'audi', name: 'Audi', zh: '奥迪', color: '#a7adb3', text: '#c4001c',
    livery: ['#b8bcc1', '#1b1b1f', '#e2001a'],
    pace: 0.986,
    sponsors: { sidepod: 'REVOLUT', wing: 'CASTROL', nose: 'BP' },
    drivers: [
      { num: 27, code: 'HUL', helmet: ['#b8bcc1', '#e2001a', '#1b1b1f'] },
      { num: 5, code: 'BOR', helmet: ['#ffdf00', '#009c3b', '#1b1b1f'] },
    ],
  },
  {
    id: 'williams', name: 'Williams', zh: '威廉姆斯', color: '#64c4ff', text: '#0b1d3a',
    livery: ['#0a1e5c', '#00a3e0', '#ffffff'],
    pace: 0.984,
    sponsors: { sidepod: 'ATLASSIAN', wing: 'DURACELL', nose: 'GULF' },
    drivers: [
      { num: 23, code: 'ALB', helmet: ['#0a1e5c', '#00a3e0', '#ff2d6f'] },
      { num: 55, code: 'SAI', helmet: ['#e10600', '#ffd200', '#0a1e5c'] },
    ],
  },
  {
    id: 'astonmartin', name: 'Aston Martin', zh: '阿斯顿·马丁', color: '#229971', text: '#ffffff',
    livery: ['#00594f', '#cedc00', '#00594f'],
    pace: 0.980,
    sponsors: { sidepod: 'ARAMCO', wing: 'COGNIZANT', nose: 'VALVOLINE' },
    drivers: [
      { num: 14, code: 'ALO', helmet: ['#00a3e0', '#ffd200', '#e10600'] },
      { num: 18, code: 'STR', helmet: ['#00594f', '#cedc00', '#ffffff'] },
    ],
  },
  {
    id: 'cadillac', name: 'Cadillac', zh: '凯迪拉克', color: '#1e1e24', text: '#ffffff',
    livery: ['#111114', '#f2f2f2', '#c9a14a'],
    pace: 0.975,
    sponsors: { sidepod: 'TWG', wing: 'GM', nose: 'MOBIL 1' },
    drivers: [
      { num: 11, code: 'PER', helmet: ['#111114', '#c9a14a', '#009c3b'] },
      { num: 77, code: 'BOT', helmet: ['#f2f2f2', '#00a3e0', '#c9a14a'] },
    ],
  },
];
export const TEAM_COLORS = TEAMS.map((t) => t.color);
