export type MaterialId = 'fern' | 'ginkgo' | 'lace' | 'glass' | 'sprig' | 'gauze'
export type PaperFormat = 'portrait' | 'landscape'

export interface PlacedObject {
  id: string
  material: MaterialId
  x: number
  y: number
  angle: number
  scale: number
  transmission: number
}

export interface Plate {
  format: PaperFormat
  objects: PlacedObject[]
}

export interface ExposureRecipe {
  plate: Plate
  seconds: number
  intensity: number
}

export interface ExposedSheet extends ExposureRecipe {
  dose: Float32Array
  width: number
  height: number
}

/** 纸在冲洗槽中的姿态。cx/cy 为纸面中心在槽内的位置（槽内像素）。 */
export interface Dip {
  cx: number
  cy: number
  /** 顺时针转过的 90° 次数。 */
  turn: 0 | 1 | 2 | 3
  /** 槽中水线的高度（槽内像素）。 */
  waterY: number
}

/** 一次提拉/入槽记录：当时纸的姿态、已洗程度，以及还看得见的湿边。 */
export interface LiftRecord {
  id: string
  /** 第几次操作，从 1 起。 */
  order: number
  /** 累计冲洗时长（秒）。 */
  seconds: number
  kind: 'dip' | 'lift'
  dip: Dip
  /** 入水深度（0–1），提起时为 0。 */
  depth: number
  /** 平均已洗程度（0–1）。 */
  washed: number
  /** 仍看得见湿边的纸面比例（0–1）。 */
  wet: number
  /** 32×32 的已洗程度缩略图，PNG data URL。 */
  thumbnail: string
}

/** 收藏里保存的冲洗现场：可以回看，也可以接着冲。 */
export interface RinseSnapshot {
  lifts: LiftRecord[]
  /** 纸面格点（base64 Uint8）与网格尺寸。 */
  washed: string
  water: string
  cols: number
  rows: number
  width: number
  height: number
  /** 单位面积蓄水量与毛细速度。 */
  capacity: number
  capillary: number
  /** 已冲洗的秒数与当时的姿态。 */
  seconds: number
  dip: Dip
}

export interface PrintRecord {
  id: string
  title: string
  date: string
  image: string
  recipe: ExposureRecipe
  /** 可回看的冲洗过程；旧收藏可能没有。 */
  rinse?: RinseSnapshot
}
