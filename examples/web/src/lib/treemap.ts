export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** How far from a square the worst rectangle of a row is, 1 is a square */
function worstRatio(areas: number[], side: number): number {
  let sum = 0
  for (const area of areas) sum += area
  const thickness = sum / side
  let worst = 1
  for (const area of areas) {
    const length = area / thickness
    worst = Math.max(worst, length / thickness, thickness / length)
  }
  return worst
}

/**
 * Sizes to draw, so that a small one next to a huge one can still be seen and
 * clicked: none is under `share` of the total
 */
export function visibleSizes(sizes: number[], share: number): number[] {
  let total = 0
  for (const size of sizes) total += size
  const smallest = total * Math.min(share, 0.5 / sizes.length)
  return sizes.map((size) => Math.max(size, smallest))
}

/**
 * Splits `box` into one rectangle per size, with areas in proportion to them.
 * Sizes go largest first, and rows along the shorter side keep the rectangles
 * close to squares (the "squarified" treemap).
 */
export function treemap(sizes: number[], box: Rect): Rect[] {
  let total = 0
  for (const size of sizes) total += size
  if (total === 0) return sizes.map(() => ({ ...box, width: 0, height: 0 }))

  const scale = (box.width * box.height) / total
  const areas = sizes.map((size) => size * scale)
  const rects: Rect[] = []
  let { x, y, width, height } = box

  while (rects.length < areas.length) {
    const isWide = width >= height
    const side = isWide ? height : width
    if (side <= 0) {
      rects.push({ x, y, width: 0, height: 0 })
      continue
    }

    const row = [areas[rects.length]]
    for (const area of areas.slice(rects.length + 1)) {
      const longer = [...row, area]
      if (worstRatio(longer, side) > worstRatio(row, side)) break
      row.push(area)
    }

    let sum = 0
    for (const area of row) sum += area
    const thickness = sum / side
    let offset = 0
    for (const area of row) {
      const length = thickness === 0 ? 0 : area / thickness
      if (isWide) {
        rects.push({ x, y: y + offset, width: thickness, height: length })
      } else {
        rects.push({ x: x + offset, y, width: length, height: thickness })
      }
      offset += length
    }

    if (isWide) {
      x += thickness
      width -= thickness
    } else {
      y += thickness
      height -= thickness
    }
  }
  return rects
}
