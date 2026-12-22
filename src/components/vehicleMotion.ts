type Point = [number, number]

export function vehicleMotion(
    initial: Point,
    ping: string | null,
    draw: (point: Point) => void
) {
    let current = initial
    let target = initial
    let lastPing = Date.parse(ping ?? '')
    let received = performance.now()
    let frame: number | undefined

    const cancel = () => {
        if (frame !== undefined) cancelAnimationFrame(frame)
        frame = undefined
    }

    function update(next: Point, timestamp: string | null) {
        const time = Date.parse(timestamp ?? '')

        if (Number.isFinite(time) && Number.isFinite(lastPing) && time < lastPing) {
            return
        }

        const unchanged =
            next[0] === target[0] && next[1] === target[1]

        if (unchanged && (!Number.isFinite(time) || time === lastPing)) {
            return
        }

        const now = performance.now()

        const interval =
            Number.isFinite(time) && Number.isFinite(lastPing) && time > lastPing
                ? time - lastPing
                : now - received

        lastPing = Number.isFinite(time) ? time : lastPing
        received = now

        if (unchanged) return

        cancel()

        const start = current
        target = next

        // Animate across most of the GPS update interval.
        const duration = Math.min(4500, Math.max(500, interval * 0.9))

        function animate(at: number) {
            const t = Math.max(0, Math.min(1, (at - now) / duration))

            // Smooth acceleration and deceleration.
            const eased = t * t * (3 - 2 * t)

            current = t === 1 ? next : [
                start[0] + (next[0] - start[0]) * eased,
                start[1] + (next[1] - start[1]) * eased,
            ]

            draw(current)

            frame = t < 1 ? requestAnimationFrame(animate) : undefined
        }

        frame = requestAnimationFrame(animate)
    }

    return { update, cancel }
}
