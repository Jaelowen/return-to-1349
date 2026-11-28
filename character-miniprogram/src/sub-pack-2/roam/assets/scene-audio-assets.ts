declare const __AUDIO_BASE_URL__: string;

export type SceneAudioCategory = 'ambient' | 'clue' | 'cathedral' | 'storm';
export type SceneAudioMode = 'intermittent' | 'loop' | 'clue' | 'event' | 'interior_loop' | 'cutscene';

export interface SceneAudioAsset {
  id: string;
  category: SceneAudioCategory;
  mode: SceneAudioMode;
  title: string;
  file: string;
  url: string;
  version: string;
  byteLength: number;
  md5: string;
  duration: number;
  position: [number, number, number];
  refDistance: number;
  maxDistance: number;
  triggerDistance?: number;
  minIntervalSec?: number;
  maxIntervalSec?: number;
  cooldownSec?: number;
  volume: number;
}

const BASE = (typeof __AUDIO_BASE_URL__ === 'string' && __AUDIO_BASE_URL__
  ? __AUDIO_BASE_URL__
  : 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio').replace(/\/+$/, '');

function assetUrl(file: string): string {
  return `${BASE}/${file}`;
}

export const SCENE_AUDIO_BASE_URL = BASE;

/**
 * 28 active runtime audio assets:
 * - A01-A10 (10 street ambients)
 * - C01-C10 (10 unified narrative clues)
 * - D01, D02, H01, H02, H03 (5 cathedral door, locked bump, hall ambience, 7-star chime & altar resonance)
 * - S01-S03 (3 storm cutscene tracks)
 * All runtime assets are hosted on Tencent Cloud COS (or local asset server in dev)
 * and cached in USER_DATA_PATH/audio/ with MD5 verification to keep sub-pack-2 under 2 MB.
 */
export const SCENE_AUDIO_ASSETS: SceneAudioAsset[] = [
  // --- 10 Street Ambients (A01-A10) ---
  {
    id: 'A01', category: 'ambient', mode: 'intermittent', title: '南巷窗内拧湿衣',
    file: 'A01.mp3', url: assetUrl('A01.mp3'), version: '8d5990f241776c1a',
    byteLength: 19628, md5: '4871d7dc8b32e40fb9d06d1910ea573e', duration: 3.264,
    position: [-3.3, 1.8, 22.1], refDistance: 2.2, maxDistance: 11.0,
    minIntervalSec: 9, maxIntervalSec: 16, volume: 0.42,
  },
  {
    id: 'A02', category: 'ambient', mode: 'intermittent', title: '相邻住宅抖开湿衣搭绳',
    file: 'A02.mp3', url: assetUrl('A02.mp3'), version: '88b0b08bb559c512',
    byteLength: 10268, md5: 'dc3bdaf303bb1c8a42f57af8731b805d', duration: 1.704,
    position: [3.2, 2.2, 26.5], refDistance: 2.2, maxDistance: 11.0,
    minIntervalSec: 10, maxIntervalSec: 18, volume: 0.40,
  },
  {
    id: 'A03', category: 'ambient', mode: 'intermittent', title: '住宅窗后单词册翻页',
    file: 'A03.mp3', url: assetUrl('A03.mp3'), version: '10525c72c2dcc239',
    byteLength: 6092, md5: '3dfec8bf2f683dc150a27014c60c4f48', duration: 1.008,
    position: [-3.3, 1.8, 37.4], refDistance: 2.0, maxDistance: 9.5,
    minIntervalSec: 11, maxIntervalSec: 20, volume: 0.38,
  },
  {
    id: 'A04', category: 'ambient', mode: 'intermittent', title: '拐角茶店窗边瓷杯落碟',
    file: 'A04.mp3', url: assetUrl('A04.mp3'), version: '6c2d52965b297dd0',
    byteLength: 8252, md5: '31b888f8073f0ff743bd0bbf95718743', duration: 1.368,
    position: [-3.3, 1.9, 10.1], refDistance: 2.2, maxDistance: 10.0,
    minIntervalSec: 9, maxIntervalSec: 17, volume: 0.38,
  },
  {
    id: 'A05', category: 'ambient', mode: 'intermittent', title: '茶店里侧茶壶倒茶',
    file: 'A05.mp3', url: assetUrl('A05.mp3'), version: 'a8e7d694829d3ead',
    byteLength: 21068, md5: 'bfac188c94aa212d72f4667b5dcc87c5', duration: 3.504,
    position: [-8.7, 1.9, 4.7], refDistance: 2.2, maxDistance: 10.5,
    minIntervalSec: 10, maxIntervalSec: 18, volume: 0.40,
  },
  {
    id: 'A06', category: 'ambient', mode: 'intermittent', title: '主街车道马匹踏石远去',
    file: 'A06.mp3', url: assetUrl('A06.mp3'), version: '056dcabe05786672',
    byteLength: 31580, md5: '99cc162bf4cf1d683dbd6bce594b6d96', duration: 5.256,
    position: [5.5, 0.4, 0.0], refDistance: 3.5, maxDistance: 18.0,
    minIntervalSec: 14, maxIntervalSec: 24, volume: 0.48,
  },
  {
    id: 'A07', category: 'ambient', mode: 'intermittent', title: '排屋窗边木窗闩轻响',
    file: 'A07.mp3', url: assetUrl('A07.mp3'), version: 'c27bb2e15eb8d492',
    byteLength: 3644, md5: '18c3b404621d4f336f0915a5d1c8b846', duration: 0.6,
    position: [11.2, 2.2, -4.8], refDistance: 2.2, maxDistance: 10.5,
    minIntervalSec: 12, maxIntervalSec: 22, volume: 0.40,
  },
  {
    id: 'A08', category: 'ambient', mode: 'intermittent', title: '临街屋内木椅轻挪',
    file: 'A08.mp3', url: assetUrl('A08.mp3'), version: 'b914c23f1014ed2d',
    byteLength: 9404, md5: 'd09486f1cbf14f97a337ebd149ba7867', duration: 1.56,
    position: [-21.2, 2.2, -4.8], refDistance: 2.2, maxDistance: 10.5,
    minIntervalSec: 12, maxIntervalSec: 22, volume: 0.40,
  },
  {
    id: 'A09', category: 'ambient', mode: 'loop', title: '通往广场侧巷断续风声',
    file: 'A09.wav', url: assetUrl('A09.wav'), version: '623c853fea017c97',
    byteLength: 396944, md5: '4044e1dcaa1528dd360f3a3f9cf835a9', duration: 9.0,
    position: [0.0, 2.5, -28.0], refDistance: 3.5, maxDistance: 16.0, volume: 0.34,
  },
  {
    id: 'A10', category: 'ambient', mode: 'intermittent', title: '教堂前广场边缘鸽群振翅飞离',
    file: 'A10.mp3', url: assetUrl('A10.mp3'), version: '698a75a74872551e',
    byteLength: 16316, md5: '29ce4eab7b145a7b4906e1fb9a055e69', duration: 2.712,
    position: [6.5, 0.5, -39.5], refDistance: 3.0, maxDistance: 15.0,
    minIntervalSec: 13, maxIntervalSec: 23, volume: 0.44,
  },

  // --- 10 Clues (C01-C10, all unified normal clues: trigger 6.5m, ref 6.0m, max 12.5m, volume 0.96, min spacing 15.11m, zero C-clues in Cathedral/Plaza Z <= -34) ---
  {
    id: 'C01', category: 'clue', mode: 'clue', title: '黛西寻亲',
    file: 'C01.mp3', url: assetUrl('C01.mp3'), version: '38f9d4f24a4c44c5',
    byteLength: 30572, md5: '88ae0927b454f407ed13d6ed7110e468', duration: 5.088,
    position: [-1.8, 1.3, -22.5], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C02', category: 'clue', mode: 'clue', title: '老科勒盼新年',
    file: 'C02.mp3', url: assetUrl('C02.mp3'), version: 'a44644241dc22c3a',
    byteLength: 48572, md5: '8a539412fe6b875edf4b69bd413a9753', duration: 8.088,
    position: [12.5, 1.4, 2.8], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C03', category: 'clue', mode: 'clue', title: '老科勒察觉雾异常',
    file: 'C03.mp3', url: assetUrl('C03.mp3'), version: '7a8c04ed2aed252b',
    byteLength: 28412, md5: 'f2f95cb87489df49bc69e508cf26dbf9', duration: 4.728,
    position: [27.5, 1.4, -2.8], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C04', category: 'clue', mode: 'clue', title: '老科勒的火腿纸袋落地',
    file: 'C04.mp3', url: assetUrl('C04.mp3'), version: '22cf67d09f5c5371',
    byteLength: 29564, md5: 'e0151914298ea38595e8775def67afa1', duration: 4.92,
    position: [42.0, 0.6, 2.8], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C05', category: 'clue', mode: 'clue', title: '丽芙盘算生计',
    file: 'C05.mp3', url: assetUrl('C05.mp3'), version: 'cde1ee4cbcad0ed2',
    byteLength: 48572, md5: 'e2d5a19ab19d835b57dde4de7e27c1f1', duration: 8.088,
    position: [3.2, 1.8, 20.5], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C06', category: 'clue', mode: 'clue', title: '丽芙出门前嘱咐大女儿',
    file: 'C06.mp3', url: assetUrl('C06.mp3'), version: '13504e52ea085dd9',
    byteLength: 26972, md5: '1dea6895c6411648f1e9e30e0b78f148', duration: 4.488,
    position: [-3.2, 1.7, 36.0], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C07', category: 'clue', mode: 'clue', title: '丽芙倒下',
    file: 'C07.mp3', url: assetUrl('C07.mp3'), version: 'bb7f3dfcd1c393b7',
    byteLength: 55628, md5: '0ee355bbc82b10e0493faddd8845abc1', duration: 9.264,
    position: [-28.5, 1.6, -4.4], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C08', category: 'clue', mode: 'clue', title: '丽芙交代藏钱',
    file: 'C08.mp3', url: assetUrl('C08.mp3'), version: '069ab4b192b05a55',
    byteLength: 55628, md5: 'c023c81f271ebb506f07e6d707b1dcdc', duration: 9.264,
    position: [-44.5, 1.6, 4.4], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C09', category: 'clue', mode: 'clue', title: '学校疏散',
    file: 'C09.mp3', url: assetUrl('C09.mp3'), version: '0384a8ad4660caa4',
    byteLength: 31580, md5: '3f807f1fa660027e2a5faad24a007b05', duration: 5.256,
    position: [-13.0, 1.6, -4.6], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 4.0, volume: 0.96,
  },
  {
    id: 'C10', category: 'clue', mode: 'clue', title: '梦境中的人群',
    file: 'C10.mp3', url: assetUrl('C10.mp3'), version: 'be3e10abcd9600b0',
    byteLength: 39932, md5: '2ff869bdc5cf7c259cd79f9f088f8ffb', duration: 6.648,
    position: [0.0, 1.5, 53.0], refDistance: 6.0, maxDistance: 12.5,
    triggerDistance: 6.5, cooldownSec: 5.0, volume: 0.96,
  },

  // --- Cathedral Event, Locked Door, Interior Ambience & 7-Star Cutscene Audio (D01, D02, H01, H02, H03) ---
  {
    id: 'D01', category: 'cathedral', mode: 'event', title: '圣赛缪尔双扇大门开启',
    file: 'D01.mp3', url: assetUrl('D01.mp3'), version: 'b1e0d8313ed752c1',
    byteLength: 19340, md5: 'f304c14dd57bef22fab38b0d3d2c3c61', duration: 3.216,
    position: [0.0, 1.8, -46.1], refDistance: 8.5, maxDistance: 28.0, volume: 1.0,
  },
  {
    id: 'D02', category: 'cathedral', mode: 'event', title: '圣赛缪尔锁门撞击与神殿引导语音',
    file: 'D02.mp3', url: assetUrl('D02.mp3'), version: '9a86041b6310353a',
    byteLength: 49725, md5: 'f7e4bede2a628ac3edfcda60c760a2ab', duration: 8.28,
    position: [0.0, 1.6, -46.1], refDistance: 6.0, maxDistance: 16.0, cooldownSec: 11.0, volume: 0.90,
  },
  {
    id: 'H01', category: 'cathedral', mode: 'interior_loop', title: '圣赛缪尔祈祷厅室内底声',
    file: 'H01.wav', url: assetUrl('H01.wav'), version: '3b7fb7e2bc800dc1',
    byteLength: 441044, md5: '1448bb901d2805e297bfcd608d59a430', duration: 10.0,
    position: [0.0, 4.0, -61.0], refDistance: 12.0, maxDistance: 30.0, volume: 0.58,
  },
  {
    id: 'H02', category: 'cathedral', mode: 'cutscene', title: '单颗星辰孔洞点亮',
    file: 'H02.mp3', url: assetUrl('H02.mp3'), version: '2e503aaa562a4333',
    byteLength: 4941, md5: 'fedc589c6ff9191f88cd849893e0178a', duration: 0.816,
    position: [0.0, 9.5, -75.0], refDistance: 100.0, maxDistance: 200.0, volume: 0.90,
  },
  {
    id: 'H03', category: 'cathedral', mode: 'cutscene', title: '圣坛石厅余响',
    file: 'H03.mp3', url: assetUrl('H03.mp3'), version: '744c0d5f15ca7384',
    byteLength: 17181, md5: '84bb2ee8b8f5410610116897cfd90436', duration: 2.856,
    position: [0.0, 4.5, -74.0], refDistance: 100.0, maxDistance: 200.0, volume: 0.92,
  },

  // --- Storm Cutscene Audio (S01-S03: Lord of Storms Oracle B, Strong Wind A, In-Cloud Thunder A) ---
  {
    id: 'S01', category: 'storm', mode: 'cutscene', title: '风暴之主神谕（奇克，你越界了。）',
    file: 'S01.mp3', url: assetUrl('S01.mp3'), version: 'ae37fe376dd3f307',
    byteLength: 42668, md5: '26e8e5555c93fa1ea80d10edd786cc31', duration: 5.328,
    position: [0.0, 18.0, 0.0], refDistance: 100.0, maxDistance: 200.0, volume: 1.0,
  },
  {
    id: 'S02', category: 'storm', mode: 'cutscene', title: '主街推雾强风',
    file: 'S02.mp3', url: assetUrl('S02.mp3'), version: '970b36be1334ef11',
    byteLength: 44588, md5: 'fc528250b3da78139265667f23d4d8ca', duration: 5.568,
    position: [0.0, 6.0, 0.0], refDistance: 100.0, maxDistance: 200.0, volume: 0.92,
  },
  {
    id: 'S03', category: 'storm', mode: 'cutscene', title: '东端云内重雷与远滚尾音',
    file: 'S03.mp3', url: assetUrl('S03.mp3'), version: '0b3ae509e2f4c06b',
    byteLength: 56492, md5: 'bc655742ff423329be962e4bf44cd8f6', duration: 7.056,
    position: [45.0, 16.0, 0.0], refDistance: 100.0, maxDistance: 200.0, volume: 0.96,
  },
];

export const SCENE_AUDIO_MAP: Record<string, SceneAudioAsset> = Object.fromEntries(
  SCENE_AUDIO_ASSETS.map(a => [a.id, a]),
);
