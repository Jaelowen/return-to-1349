export type SaveSlotId = 1 | 2 | 3;

export const SAVE_SLOT_IDS: readonly SaveSlotId[] = [1, 2, 3];
export const SAVE_STORAGE_KEY = 'return_to_1349_saves_v1';
export const TOTAL_CLUE_COUNT = 10;

export const VALID_CLUE_IDS = [
  'C01',
  'C02',
  'C03',
  'C04',
  'C05',
  'C06',
  'C07',
  'C08',
  'C09',
  'C10',
] as const;

const VALID_CLUE_SET = new Set<string>(VALID_CLUE_IDS);

export interface SavedPose {
  position: [number, number, number];
  heading: number;
  yaw: number;
  pitch: number;
}

export interface WorldSnapshot {
  pose: SavedPose;
  heardClues: string[];
  stormCompleted: boolean;
  cathedralUnlocked: boolean;
}

export interface SaveSlotRecord {
  schemaVersion: 1;
  slotId: SaveSlotId;
  savedAt: number;
  pose: SavedPose;
  heardClues: string[];
  stormCompleted: boolean;
  cathedralUnlocked: boolean;
  openingSeen: boolean;
  endingReached: boolean;
}

export interface SaveStoreData {
  schemaVersion: 1;
  lastPlayedSlotId: SaveSlotId | null;
  slots: Record<SaveSlotId, SaveSlotRecord | null>;
}

export interface SaveStorageLike {
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, data: unknown): void;
}

export function createEmptySaveStoreData(): SaveStoreData {
  return {
    schemaVersion: 1,
    lastPlayedSlotId: null,
    slots: {
      1: null,
      2: null,
      3: null,
    },
  };
}

export function isSaveSlotId(value: unknown): value is SaveSlotId {
  return value === 1 || value === 2 || value === 3;
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function sanitizePose(raw: unknown): SavedPose | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.position) || obj.position.length !== 3) return null;
  const [x, y, z] = obj.position;
  if (
    !isFiniteInRange(x, -500, 500) ||
    !isFiniteInRange(y, -50, 200) ||
    !isFiniteInRange(z, -500, 500)
  ) {
    return null;
  }
  if (
    !isFiniteInRange(obj.heading, -100, 100) ||
    !isFiniteInRange(obj.yaw, -100, 100) ||
    !isFiniteInRange(obj.pitch, -Math.PI, Math.PI)
  ) {
    return null;
  }
  return {
    position: [x, y, z],
    heading: obj.heading,
    yaw: obj.yaw,
    pitch: obj.pitch,
  };
}

export function sanitizeHeardClues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_CLUE_SET.has(item)) {
      unique.add(item);
    }
  }
  return VALID_CLUE_IDS.filter(id => unique.has(id));
}

function sanitizeSlotRecord(raw: unknown, expectedSlotId: SaveSlotId): SaveSlotRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return null;
  if (obj.slotId !== expectedSlotId) return null;
  if (typeof obj.savedAt !== 'number' || !Number.isFinite(obj.savedAt) || obj.savedAt <= 0) return null;
  const pose = sanitizePose(obj.pose);
  if (!pose) return null;
  if (
    typeof obj.stormCompleted !== 'boolean' ||
    typeof obj.cathedralUnlocked !== 'boolean' ||
    typeof obj.openingSeen !== 'boolean' ||
    typeof obj.endingReached !== 'boolean'
  ) {
    return null;
  }
  return {
    schemaVersion: 1,
    slotId: expectedSlotId,
    savedAt: Math.round(obj.savedAt),
    pose,
    heardClues: sanitizeHeardClues(obj.heardClues),
    stormCompleted: obj.stormCompleted,
    cathedralUnlocked: obj.cathedralUnlocked,
    openingSeen: obj.openingSeen,
    endingReached: obj.endingReached,
  };
}

export function cloneSlotRecord(record: Readonly<SaveSlotRecord>): SaveSlotRecord {
  return {
    schemaVersion: 1,
    slotId: record.slotId,
    savedAt: record.savedAt,
    pose: {
      position: [record.pose.position[0], record.pose.position[1], record.pose.position[2]],
      heading: record.pose.heading,
      yaw: record.pose.yaw,
      pitch: record.pose.pitch,
    },
    heardClues: [...record.heardClues],
    stormCompleted: record.stormCompleted,
    cathedralUnlocked: record.cathedralUnlocked,
    openingSeen: record.openingSeen,
    endingReached: record.endingReached,
  };
}

export function parseSaveStoreData(raw: unknown): SaveStoreData {
  if (raw === null || raw === undefined || raw === '') {
    return createEmptySaveStoreData();
  }
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createEmptySaveStoreData();
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return createEmptySaveStoreData();
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return createEmptySaveStoreData();
  }
  const rawSlots = obj.slots;
  if (!rawSlots || typeof rawSlots !== 'object') {
    return createEmptySaveStoreData();
  }
  const slotMap = rawSlots as Record<string, unknown>;
  const slots: Record<SaveSlotId, SaveSlotRecord | null> = {
    1: sanitizeSlotRecord(slotMap['1'], 1),
    2: sanitizeSlotRecord(slotMap['2'], 2),
    3: sanitizeSlotRecord(slotMap['3'], 3),
  };

  let lastPlayedSlotId: SaveSlotId | null = null;
  if (isSaveSlotId(obj.lastPlayedSlotId) && slots[obj.lastPlayedSlotId] !== null) {
    lastPlayedSlotId = obj.lastPlayedSlotId;
  } else {
    lastPlayedSlotId = findMostRecentSlotId(slots);
  }

  return {
    schemaVersion: 1,
    lastPlayedSlotId,
    slots,
  };
}

function findMostRecentSlotId(slots: Record<SaveSlotId, SaveSlotRecord | null>): SaveSlotId | null {
  let latestId: SaveSlotId | null = null;
  let latestTime = -1;
  for (const id of SAVE_SLOT_IDS) {
    const rec = slots[id];
    if (rec && rec.savedAt > latestTime) {
      latestTime = rec.savedAt;
      latestId = id;
    }
  }
  return latestId;
}

export function getSlotStageLabel(record: Readonly<SaveSlotRecord>): string {
  if (record.endingReached) return '终章余响';
  if (record.cathedralUnlocked || record.heardClues.length >= 7) return '教堂已启';
  if (record.stormCompleted || record.heardClues.length >= 5) return '雾散雨夜';
  return '浓雾街巷';
}

export function getSlotProgressSummary(record: Readonly<SaveSlotRecord>): {
  heardCount: number;
  totalCount: number;
  ratio: number;
  label: string;
} {
  const heardCount = Math.max(0, Math.min(TOTAL_CLUE_COUNT, record.heardClues.length));
  return {
    heardCount,
    totalCount: TOTAL_CLUE_COUNT,
    ratio: heardCount / TOTAL_CLUE_COUNT,
    label: `调查进度 ${heardCount} / ${TOTAL_CLUE_COUNT}`,
  };
}

export function formatSaveTime(savedAt: number): string {
  if (!Number.isFinite(savedAt) || savedAt <= 0) return '--/-- --:--';
  const d = new Date(savedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createDefaultStorage(): SaveStorageLike {
  return {
    getStorageSync(key: string): unknown {
      if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
        return wx.getStorageSync(key);
      }
      return '';
    },
    setStorageSync(key: string, data: unknown): void {
      if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
        wx.setStorageSync(key, data);
      }
    },
  };
}

export interface SaveSlotWriteInput {
  savedAt?: number;
  pose: SavedPose;
  heardClues: ReadonlyArray<string>;
  stormCompleted: boolean;
  cathedralUnlocked: boolean;
  openingSeen: boolean;
  endingReached: boolean;
}

/**
 * Synchronous 3-slot local archive store backed by wx.setStorageSync / wx.getStorageSync.
 * Validates schema and fields strictly on read and never throws on corrupt storage.
 */
export class SaveStore {
  private readonly storage: SaveStorageLike;
  private readonly key: string;
  private data: SaveStoreData;

  constructor(storage?: SaveStorageLike, key = SAVE_STORAGE_KEY) {
    this.storage = storage ?? createDefaultStorage();
    this.key = key;
    this.data = this.readFromStorage();
  }

  private readFromStorage(): SaveStoreData {
    try {
      const raw = this.storage.getStorageSync(this.key);
      return parseSaveStoreData(raw);
    } catch {
      return createEmptySaveStoreData();
    }
  }

  private writeToStorage(): void {
    try {
      this.storage.setStorageSync(this.key, JSON.stringify(this.data));
    } catch {
      // Never crash game loop if storage quota or host API fails
    }
  }

  reload(): SaveStoreData {
    this.data = this.readFromStorage();
    return this.getData();
  }

  getData(): SaveStoreData {
    return {
      schemaVersion: 1,
      lastPlayedSlotId: this.data.lastPlayedSlotId,
      slots: {
        1: this.data.slots[1] ? cloneSlotRecord(this.data.slots[1]) : null,
        2: this.data.slots[2] ? cloneSlotRecord(this.data.slots[2]) : null,
        3: this.data.slots[3] ? cloneSlotRecord(this.data.slots[3]) : null,
      },
    };
  }

  getSlot(slotId: SaveSlotId): SaveSlotRecord | null {
    const rec = this.data.slots[slotId];
    return rec ? cloneSlotRecord(rec) : null;
  }

  saveSlot(slotId: SaveSlotId, input: SaveSlotWriteInput): SaveSlotRecord | null {
    const pose = sanitizePose(input.pose);
    if (!pose) return null;
    const savedAt =
      typeof input.savedAt === 'number' && Number.isFinite(input.savedAt) && input.savedAt > 0
        ? Math.round(input.savedAt)
        : Date.now();
    const record: SaveSlotRecord = {
      schemaVersion: 1,
      slotId,
      savedAt,
      pose,
      heardClues: sanitizeHeardClues(input.heardClues),
      stormCompleted: Boolean(input.stormCompleted),
      cathedralUnlocked: Boolean(input.cathedralUnlocked),
      openingSeen: Boolean(input.openingSeen),
      endingReached: Boolean(input.endingReached),
    };
    this.data.slots[slotId] = record;
    this.data.lastPlayedSlotId = slotId;
    this.writeToStorage();
    return cloneSlotRecord(record);
  }

  markEndingReached(slotId: SaveSlotId, savedAt = Date.now()): SaveSlotRecord | null {
    const existing = this.data.slots[slotId];
    if (!existing) return null;
    existing.endingReached = true;
    existing.savedAt = Math.round(savedAt);
    this.data.lastPlayedSlotId = slotId;
    this.writeToStorage();
    return cloneSlotRecord(existing);
  }

  deleteSlot(slotId: SaveSlotId): SaveStoreData {
    this.data.slots[slotId] = null;
    if (this.data.lastPlayedSlotId === slotId) {
      this.data.lastPlayedSlotId = findMostRecentSlotId(this.data.slots);
    }
    this.writeToStorage();
    return this.getData();
  }

  clearAll(): SaveStoreData {
    this.data = createEmptySaveStoreData();
    this.writeToStorage();
    return this.getData();
  }
}
