/**
 * Excalidraw-compatible laser pointer trail.
 *
 * Adapted directly from `@excalidraw/laser-pointer`, `packages/excalidraw/laserTrails.ts`,
 * and `packages/excalidraw/animatedTrail.ts` (MIT License, Copyright (c) 2020 Excalidraw).
 */

export type LaserPoint = [x: number, y: number, r: number]

export type SizeMappingDetails = {
  pressure: number
  runningLength: number
  currentIndex: number
  totalLength: number
}

export type LaserPointerOptions = {
  /** @default 2 */
  size: number
  streamline: number
  simplify: number
  simplifyPhase: 'tail' | 'output' | 'input'
  keepHead: boolean
  sizeMapping: (details: SizeMappingDetails) => number
}

export const DEFAULT_LASER_COLOR = 'red'
export const LASER_DECAY_TIME = 1000
export const LASER_DECAY_LENGTH = 50
export const LASER_STREAMLINE = 0.4

export const easeOut = (k: number) => 1 - Math.pow(1 - k, 4)

function add([ax, ay, ar]: LaserPoint, [bx, by, br]: LaserPoint): LaserPoint {
  return [ax + bx, ay + by, ar + br]
}

function sub([ax, ay, ar]: LaserPoint, [bx, by, br]: LaserPoint): LaserPoint {
  return [ax - bx, ay - by, ar - br]
}

function smul([x, y, r]: LaserPoint, s: number): LaserPoint {
  return [x * s, y * s, r * s]
}

function norm([x, y, r]: LaserPoint): LaserPoint {
  const m = Math.sqrt(x ** 2 + y ** 2)
  return m === 0 ? [0, 0, r] : [x / m, y / m, r]
}

function rot([x, y, r]: LaserPoint, rad: number): LaserPoint {
  return [
    Math.cos(rad) * x - Math.sin(rad) * y,
    Math.sin(rad) * x + Math.cos(rad) * y,
    r,
  ]
}

function plerp(a: LaserPoint, b: LaserPoint, t: number): LaserPoint {
  return add(a, smul(sub(b, a), t))
}

function angle(p: LaserPoint, p1: LaserPoint, p2: LaserPoint): number {
  return Math.atan2(p2[1] - p[1], p2[0] - p[0]) - Math.atan2(p1[1] - p[1], p1[0] - p[0])
}

function normAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function mag([x, y]: LaserPoint): number {
  return Math.sqrt(x ** 2 + y ** 2)
}

function dist([ax, ay]: LaserPoint, [bx, by]: LaserPoint): number {
  return Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2)
}

function runLength(ps: LaserPoint[]): number {
  if (ps.length < 2) return 0
  let len = 0
  for (let i = 1; i <= ps.length - 1; i++) len += dist(ps[i - 1], ps[i])
  len += dist(ps[ps.length - 2], ps[ps.length - 1])
  return len
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function distancePointToSegment(p3: LaserPoint, p1: LaserPoint, p2: LaserPoint): number {
  const sMag = dist(p1, p2)
  if (sMag === 0) return dist(p3, p1)
  const u = clamp(
    ((p3[0] - p1[0]) * (p2[0] - p1[0]) + (p3[1] - p1[1]) * (p2[1] - p1[1])) / sMag ** 2,
    0,
    1,
  )
  const pi: LaserPoint = [p1[0] + u * (p2[0] - p1[0]), p1[1] + u * (p2[1] - p1[1]), p3[2]]
  return dist(pi, p3)
}

function douglasPeucker(points: LaserPoint[], epsilon: number): LaserPoint[] {
  if (epsilon === 0 || points.length <= 2) return points
  const first = points[0], last = points[points.length - 1]
  let maxDistance = 0, maxIndex = -1
  for (let index = 0; index < points.length; index++) {
    const distance = distancePointToSegment(points[index], first, last)
    if (distance > maxDistance) { maxDistance = distance; maxIndex = index }
  }
  if (maxDistance >= epsilon) {
    const maxIndexPoint = points[maxIndex]
    return [
      ...douglasPeucker([first, ...points.slice(1, maxIndex), maxIndexPoint], epsilon).slice(0, -1),
      maxIndexPoint,
      ...douglasPeucker([maxIndexPoint, ...points.slice(maxIndex, -1), last], epsilon).slice(1),
    ]
  }
  return [first, last]
}

export class LaserPointer {
  static defaults: LaserPointerOptions = {
    size: 2,
    streamline: 0.45,
    simplify: 0.1,
    simplifyPhase: 'output',
    keepHead: false,
    sizeMapping: () => 1,
  }

  static constants = {
    cornerDetectionMaxAngle: 75,
    cornerDetectionVariance: (s: number) => (s > 35 ? 0.5 : 1),
    maxTailLength: 50,
  }

  options: LaserPointerOptions
  originalPoints: LaserPoint[] = []
  private stablePoints: LaserPoint[] = []
  private tailPoints: LaserPoint[] = []
  private isFresh = true

  constructor(options: Partial<LaserPointerOptions>) {
    this.options = Object.assign({}, LaserPointer.defaults, options)
  }

  private get lastPoint(): LaserPoint {
    return this.tailPoints[this.tailPoints.length - 1] ?? this.stablePoints[this.stablePoints.length - 1]
  }

  addPoint(point: LaserPoint) {
    const lastPoint = this.originalPoints[this.originalPoints.length - 1]
    if (lastPoint && lastPoint[0] === point[0] && lastPoint[1] === point[1]) return
    this.originalPoints.push(point)
    if (this.isFresh) {
      this.isFresh = false
      this.stablePoints.push(point)
      return
    }
    if (this.options.streamline > 0) {
      point = plerp(this.lastPoint, point, 1 - this.options.streamline)
    }
    this.tailPoints.push(point)
    if (runLength(this.tailPoints) > LaserPointer.constants.maxTailLength) {
      this.stabilizeTail()
    }
  }

  close() {
    this.stabilizeTail()
  }

  stabilizeTail() {
    this.stablePoints.push(...this.tailPoints)
    this.tailPoints = []
  }

  private getSize(
    sizeOverride: number | undefined,
    pressure: number,
    index: number,
    totalLength: number,
    runningLength: number,
  ) {
    return (
      (sizeOverride ?? this.options.size) *
      this.options.sizeMapping({ pressure, runningLength, currentIndex: index, totalLength })
    )
  }

  getStrokeOutline(sizeOverride?: number): LaserPoint[] {
    if (this.isFresh) return []

    let points = [...this.stablePoints, ...this.tailPoints]
    if (this.options.simplify > 0 && this.options.simplifyPhase === 'input') {
      points = douglasPeucker(points, this.options.simplify)
    }

    const len = points.length
    if (len === 0) return []

    if (len === 1) {
      const c = points[0]
      const size = this.getSize(sizeOverride, c[2], 0, len, 0)
      if (size < 0.5) return []
      const ps: LaserPoint[] = []
      for (let theta = 0; theta <= Math.PI * 2; theta += Math.PI / 16) {
        ps.push(add(c, smul(rot([1, 0, 0], theta), size)))
      }
      ps.push(add(c, smul([1, 0, 0], this.getSize(sizeOverride, c[2], 0, len, 0))))
      return ps
    }

    if (len === 2) {
      const c = points[0], n = points[1]
      const cSize = this.getSize(sizeOverride, c[2], 0, len, 0)
      const nSize = this.getSize(sizeOverride, n[2], 0, len, 0)
      if (cSize < 0.5 || nSize < 0.5) return []
      const ps: LaserPoint[] = []
      const pAngle = angle(c, [c[0], c[1] - 100, c[2]], n)
      for (let theta = pAngle; theta <= Math.PI + pAngle; theta += Math.PI / 16) {
        ps.push(add(c, smul(rot([1, 0, 0], theta), cSize)))
      }
      for (let theta = Math.PI + pAngle; theta <= Math.PI * 2 + pAngle; theta += Math.PI / 16) {
        ps.push(add(n, smul(rot([1, 0, 0], theta), nSize)))
      }
      ps.push(ps[0])
      return ps
    }

    const forwardPoints: LaserPoint[] = []
    const backwardPoints: LaserPoint[] = []
    let speed = 0, prevSpeed = 0, visibleStartIndex = 0, runningLength = 0

    for (let i = 1; i < len - 1; i++) {
      const p = points[i - 1], c = points[i], n = points[i + 1]
      const pressure = c[2]
      const d = dist(p, c)
      runningLength += d
      speed = prevSpeed + (d - prevSpeed) * 0.2

      const cSize = this.getSize(sizeOverride, pressure, i, len, runningLength)
      if (cSize === 0) {
        visibleStartIndex = i + 1
        continue
      }

      const dirPC = norm(sub(p, c))
      const dirNC = norm(sub(n, c))
      const p1dirPC = rot(dirPC, Math.PI / 2)
      const p2dirPC = rot(dirPC, -Math.PI / 2)
      const p1dirNC = rot(dirNC, Math.PI / 2)
      const p2dirNC = rot(dirNC, -Math.PI / 2)

      const p1PC = add(c, smul(p1dirPC, cSize))
      const p2PC = add(c, smul(p2dirPC, cSize))
      const p1NC = add(c, smul(p1dirNC, cSize))
      const p2NC = add(c, smul(p2dirNC, cSize))

      const ftdir = add(p1dirPC, p2dirNC)
      const btdir = add(p2dirPC, p1dirNC)
      const paPC = add(c, smul(mag(ftdir) === 0 ? dirPC : norm(ftdir), cSize))
      const paNC = add(c, smul(mag(btdir) === 0 ? dirNC : norm(btdir), cSize))

      const cAngle = normAngle(angle(c, p, n))
      const D_ANGLE =
        (LaserPointer.constants.cornerDetectionMaxAngle / 180) *
        Math.PI *
        LaserPointer.constants.cornerDetectionVariance(speed)

      if (Math.abs(cAngle) < D_ANGLE) {
        const tAngle = Math.abs(normAngle(Math.PI - cAngle))
        if (tAngle === 0) continue

        if (cAngle < 0) {
          backwardPoints.push(p2PC, paNC)
          for (let theta = 0; theta <= tAngle; theta += tAngle / 4) {
            forwardPoints.push(add(c, rot(smul(p1dirPC, cSize), theta)))
          }
          for (let theta = tAngle; theta >= 0; theta -= tAngle / 4) {
            backwardPoints.push(add(c, rot(smul(p1dirPC, cSize), theta)))
          }
          backwardPoints.push(paNC, p1NC)
        } else {
          forwardPoints.push(p1PC, paPC)
          for (let theta = 0; theta <= tAngle; theta += tAngle / 4) {
            backwardPoints.push(add(c, rot(smul(p1dirPC, -cSize), -theta)))
          }
          for (let theta = tAngle; theta >= 0; theta -= tAngle / 4) {
            forwardPoints.push(add(c, rot(smul(p1dirPC, -cSize), -theta)))
          }
          forwardPoints.push(paPC, p2NC)
        }
      } else {
        forwardPoints.push(paPC)
        backwardPoints.push(paNC)
      }

      prevSpeed = speed
    }

    if (visibleStartIndex >= len - 2) {
      if (this.options.keepHead) {
        const c = points[len - 1]
        const ps: LaserPoint[] = []
        for (let theta = 0; theta <= Math.PI * 2; theta += Math.PI / 16) {
          ps.push(add(c, smul(rot([1, 0, 0], theta), this.options.size)))
        }
        ps.push(add(c, smul([1, 0, 0], this.options.size)))
        return ps
      }
      return []
    }

    const first = points[visibleStartIndex]
    const second = points[visibleStartIndex + 1]
    const penultimate = points[len - 2]
    const ultimate = points[len - 1]

    const dirFS = norm(sub(second, first))
    const dirPU = norm(sub(penultimate, ultimate))
    const ppdirFS = rot(dirFS, -Math.PI / 2)
    const ppdirPU = rot(dirPU, Math.PI / 2)

    const startCapSize = this.getSize(sizeOverride, first[2], 0, len, 0)
    const startCap: LaserPoint[] = []
    const endCapSize = this.options.keepHead
      ? this.options.size
      : this.getSize(sizeOverride, penultimate[2], len - 2, len, runningLength)
    const endCap: LaserPoint[] = []

    if (startCapSize > 0.1) {
      for (let theta = 0; theta <= Math.PI; theta += Math.PI / 16) {
        startCap.unshift(add(first, rot(smul(ppdirFS, startCapSize), -theta)))
      }
      startCap.unshift(add(first, smul(ppdirFS, -startCapSize)))
    } else {
      startCap.push(first)
    }

    for (let theta = 0; theta <= Math.PI * 3; theta += Math.PI / 16) {
      endCap.push(add(ultimate, rot(smul(ppdirPU, -endCapSize), -theta)))
    }

    const strokeOutline = [
      ...startCap,
      ...forwardPoints,
      ...endCap.reverse(),
      ...backwardPoints.reverse(),
    ]

    if (startCap.length > 0) strokeOutline.push(startCap[0])
    if (this.options.simplify > 0 && this.options.simplifyPhase === 'output') {
      return douglasPeucker(strokeOutline, this.options.simplify)
    }
    return strokeOutline
  }
}

/**
 * Matches Excalidraw's `LaserTrails` + `AnimatedTrail` lifecycle:
 * multiple independent fading trails, streamline=0.4, simplify=0,
 * decayTime=1000ms, decayLength=50 points with quartic easeOut.
 */
export class LaserTrail {
  private currentTrail?: LaserPointer
  private pastTrails: LaserPointer[] = []
  private now = 0
  readonly lifetime = LASER_DECAY_TIME
  readonly decayLength = LASER_DECAY_LENGTH

  private createPointer(): LaserPointer {
    return new LaserPointer({
      simplify: 0,
      streamline: LASER_STREAMLINE,
      sizeMapping: details => {
        const t = Math.max(0, 1 - (this.now - details.pressure) / this.lifetime)
        const l =
          (this.decayLength - Math.min(this.decayLength, details.totalLength - details.currentIndex)) /
          this.decayLength
        return Math.min(easeOut(l), easeOut(t))
      },
    })
  }

  begin(x: number, y: number, time: number) {
    this.end()
    this.now = time
    this.currentTrail = this.createPointer()
    this.currentTrail.addPoint([x, y, time])
  }

  move(x: number, y: number, time: number) {
    if (!this.currentTrail) return
    this.now = time
    this.currentTrail.addPoint([x, y, time])
  }

  end(_time?: number) {
    if (!this.currentTrail) return
    this.currentTrail.close()
    this.currentTrail.options.keepHead = false
    this.pastTrails.push(this.currentTrail)
    this.currentTrail = undefined
  }

  clear() {
    this.pastTrails = []
    this.currentTrail = undefined
  }

  sample(time: number, sizeOverride?: number) {
    this.now = time
    const outlines: LaserPoint[][] = []
    const surviving: LaserPointer[] = []
    for (const trail of this.pastTrails) {
      const outline = trail.getStrokeOutline(sizeOverride)
      if (outline.length) {
        outlines.push(outline)
        surviving.push(trail)
      }
    }
    this.pastTrails = surviving
    if (this.currentTrail) {
      const outline = this.currentTrail.getStrokeOutline(sizeOverride)
      if (outline.length) outlines.push(outline)
    }
    return {
      outlines,
      active: outlines.length > 0 || !!this.currentTrail,
      time,
    }
  }
}

/** Paint a `LaserPointer` outline with the exact quadratic-bezier smoothing of Excalidraw's `getSvgPathFromStroke`. */
export function fillLaserOutline(context: CanvasRenderingContext2D, points: LaserPoint[]) {
  const len = points.length
  if (len < 4) return
  context.beginPath()
  context.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < len - 1; i++) {
    const a = points[i], b = points[i + 1]
    context.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
  }
  context.closePath()
  context.fill()
}
