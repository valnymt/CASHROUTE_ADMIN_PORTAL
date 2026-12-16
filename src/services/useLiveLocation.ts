import { useEffect, useState } from 'react'
import Pusher from 'pusher-js'
import { portalApi } from './httpApi'

type Fix = { id: string; latitude: number; longitude: number; recordedAt: string }

export function useLiveLocation(channelName?: string | null) {
  const [connected, setConnected] = useState(false)
  const [fixes, setFixes] = useState<Map<string, Fix>>(new Map())
  useEffect(() => {
    const key = import.meta.env.VITE_REVERB_APP_KEY
    if (!channelName || !key) return

    const tls = (import.meta.env.VITE_REVERB_SCHEME ?? window.location.protocol.replace(':', '')) === 'https'
    const port = Number(import.meta.env.VITE_REVERB_PORT ?? (tls ? 443 : 8080))
    const client = new Pusher(key, {
      cluster: 'mt1',
      wsHost: import.meta.env.VITE_REVERB_HOST || window.location.hostname,
      wsPort: port,
      wssPort: port,
      forceTLS: tls,
      enabledTransports: ['ws', 'wss'],
      disableStats: true,
      channelAuthorization: {
        customHandler: ({ socketId, channelName }, callback) => {
          portalApi.authorizeLocation(socketId, channelName).then(
            data => callback(null, data),
            error => callback(error, null),
          )
        },
      },
    })
    const channel = client.subscribe(channelName)
    channel.bind('pusher:subscription_succeeded', () => setConnected(true))
    channel.bind('pusher:subscription_error', () => setConnected(false))
    client.connection.bind('state_change', ({ current }: { current: string }) => {
      if (current !== 'connected') setConnected(false)
    })
    channel.bind('trip.location.updated', (fix: Fix) => {
      setFixes(previous => {
        const last = previous.get(fix.id)
        if (last && Date.parse(last.recordedAt) >= Date.parse(fix.recordedAt)) return previous
        return new Map(previous).set(fix.id, fix)
      })
    })

    return () => {
      channel.unbind()
      client.connection.unbind('state_change')
      client.disconnect()
      setConnected(false)
      setFixes(new Map())
    }
  }, [channelName])
  return { connected, fixes }
}
