type Point = [number, number]

export function remainingRoute([longitude, latitude]: Point, points: Point[]): Point[] | null {
  const longitudeScale = 111_320 * Math.cos(latitude * Math.PI / 180)
  let nearest: { point: Point; segment: number; progress: number } | undefined
  let distance = 50

  for (let index = 0; index + 1 < points.length; index++) {
    const [lng, lat] = points[index]
    const [endLng, endLat] = points[index + 1]
    const x = (longitude - lng) * longitudeScale
    const y = (latitude - lat) * 111_320
    const dx = (endLng - lng) * longitudeScale
    const dy = (endLat - lat) * 111_320
    const length = dx * dx + dy * dy
    if (!length) continue
    const progress = Math.max(0, Math.min(1, (x * dx + y * dy) / length))
    const offset = Math.hypot(x - progress * dx, y - progress * dy)
    if (offset > distance || (nearest && offset === distance)) continue
    distance = offset
    nearest = {
      point: [lng + (endLng - lng) * progress, lat + (endLat - lat) * progress],
      segment: index,
      progress,
    }
  }

  if (!nearest) return null
  const rest = points.slice(nearest.segment + (nearest.progress === 1 ? 2 : 1))
  return rest.length ? [nearest.point, ...rest] : []
}
