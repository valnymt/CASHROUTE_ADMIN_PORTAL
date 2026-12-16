type Point = [number, number]

export function vehicleMotion(initial: Point, ping: string | null, draw: (point: Point) => void) {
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
        if (time < lastPing) return
        const unchanged = next[0] === target[0] && next[1] === target[1]
        if (unchanged && (!Number.isFinite(time) || time === lastPing)) return

        const now = performance.now()
        const interval = time > lastPing ? time - lastPing : now - received
        lastPing = time
        received = now
        if (unchanged) return

        cancel()
        const start = current
        target = next
        // Keep interpolation short so the marker catches up to the latest GPS fix.
        const duration = Math.min(1500, Math.max(350, interval))
        function animate(at: number) {
            const t = Math.max(0, Math.min(1, (at - now) / duration))
            current = t === 1 ? next : [
                start[0] + (next[0] - start[0]) * t,
                start[1] + (next[1] - start[1]) * t,
            ]
            draw(current)
            frame = t < 1 ? requestAnimationFrame(animate) : undefined
        }
        frame = requestAnimationFrame(animate)
    }
    return { update, cancel }
}
