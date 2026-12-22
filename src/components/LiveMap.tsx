import { vehicleMotion } from './vehicleMotion'
import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { LiveTrip, LiveTripLocation } from '@/services/types'
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);

// Keep the three colors in sync with the Android TripMapScreen.
const MAP_COLORS = { route: '#2563eb', pickup: '#15803d', dropoff: '#dc2626' }

function locationMarker(kind: 'vehicle' | 'pickup' | 'dropoff', tripId: string) {
    const element = document.createElement('div')
    element.className = 'grid h-9 w-9 cursor-pointer place-items-center rounded-full'
    const dot = document.createElement('span')
    if (kind === 'vehicle') {
        element.setAttribute('aria-label', 'Driver location for ' + tripId)
        element.style.backgroundColor = 'rgba(33, 150, 243, 0.2)'
        element.style.zIndex = '1'
        dot.className = 'h-4 w-4 rounded-full border-2 border-white bg-[#2196f3]'
    } else {
        const pickup = kind === 'pickup'
        element.setAttribute('aria-label', (pickup ? 'Pickup for ' : 'Drop-off for ') + tripId)
        dot.className = 'grid h-9 w-9 place-items-center rounded-full border-[3px] border-white text-base font-bold text-white shadow-sm'
        dot.style.backgroundColor = MAP_COLORS[kind]
        dot.textContent = pickup ? 'P' : 'D'
    }
    element.append(dot)
    return new maplibregl.Marker({ element, anchor: 'center', subpixelPositioning: kind === 'vehicle' })
}

function stopPopup(label: string, location: LiveTripLocation) {
    const content = document.createElement('div')
    const title = document.createElement('strong')
    title.className = 'block pr-3 text-[13px] text-plum'
    title.textContent = label + ' · ' + (location.name ?? 'Handover stop')
    content.append(title)
    for (const value of [location.address, location.contactName]) {
        if (!value) continue
        const row = document.createElement('p')
        row.className = 'mt-1 text-[12px] text-ink-60'
        row.textContent = value
        content.append(row)
    }
    const phone = location.contactPhone?.replace(/[^+\d]/g, '')
    if (phone && /^\+?\d+$/.test(phone)) {
        const call = document.createElement('a')
        call.href = 'tel:' + phone
        call.className = 'mt-2 inline-block text-[12px] font-semibold text-violet underline'
        call.textContent = 'Call ' + location.contactPhone
        content.append(call)
    }
    return new maplibregl.Popup({ offset: 25 }).setDOMContent(content)
}
type LiveMapProps = {
    trips?: LiveTrip[]
    selectedTrip?: LiveTrip | null
    routeCoordinates: [number, number][]
}

export default function LiveMap({ trips = [], selectedTrip = null, routeCoordinates }: LiveMapProps) {
    const mapContainer = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<maplibregl.Map | null>(null)
    const markersRef = useRef<maplibregl.Marker[]>([])
    const vehicleMarkersRef = useRef(new Map<string, maplibregl.Marker>())
    const motionsRef = useRef(new Map<string, ReturnType<typeof vehicleMotion>>())
    const cameraFocusRef = useRef<string | null>(null)

    // Create the map once.
    useEffect(() => {
        if (!mapContainer.current) return

        const map = new maplibregl.Map({
            container: mapContainer.current,
            style: {
                version: 8,
                sources: {
                    osm: {
                        type: 'raster',
                        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                        tileSize: 256,
                        attribution: '&copy; OpenStreetMap contributors',
                    },
                },
                layers: [
                    {
                        id: 'osm',
                        type: 'raster',
                        source: 'osm',
                    },
                ],
            },
            cooperativeGestures: window.matchMedia('(pointer: coarse)').matches,
            center: [96.1951, 16.8661],
            zoom: 13,
        })

        mapRef.current = map
        map.addControl(new maplibregl.NavigationControl(), 'top-right')

        return () => {
            motionsRef.current.forEach((motion) => motion.cancel())
            motionsRef.current.clear()

            vehicleMarkersRef.current.forEach((marker) => marker.remove())
            vehicleMarkersRef.current.clear()

            map.remove()
            mapRef.current = null
        }
    }, [])

    // Place vehicle markers and animate them between GPS updates.
    useEffect(() => {
        const map = mapRef.current
        if (!map) return

        const validTrips = trips.filter(
            (trip) =>
                trip.currentLatitude != null &&
                trip.currentLongitude != null &&
                Number.isFinite(Number(trip.currentLatitude)) &&
                Number.isFinite(Number(trip.currentLongitude)),
        )

        const activeIds = new Set(validTrips.map((trip) => trip.id))

        // Remove markers and animations for trips no longer returned.
        for (const [id, marker] of vehicleMarkersRef.current) {
            if (!activeIds.has(id)) {
                motionsRef.current.get(id)?.cancel()
                motionsRef.current.delete(id)
                marker.remove()
                vehicleMarkersRef.current.delete(id)
            }
        }

        validTrips.forEach((trip) => {
            const target: [number, number] = [
                Number(trip.currentLongitude),
                Number(trip.currentLatitude),
            ]

            const motion = motionsRef.current.get(trip.id)
            if (!motion) {
                const marker = locationMarker('vehicle', trip.id)
                    .setLngLat(target)
                    .setPopup(
                        new maplibregl.Popup({ offset: 25 }).setText(
                            `${trip.id} · ${trip.status}`,
                        ),
                    )
                    .addTo(map)

                vehicleMarkersRef.current.set(trip.id, marker)
                motionsRef.current.set(trip.id, vehicleMotion(target, trip.lastPingAt, point => marker.setLngLat(point)))
                return
            }
            motion.update(target, trip.lastPingAt)
        })
    }, [trips])
    const pickupLat = selectedTrip?.pickup?.latitude
    const pickupLng = selectedTrip?.pickup?.longitude
    const dropoffLat = selectedTrip?.dropoff?.latitude
    const dropoffLng = selectedTrip?.dropoff?.longitude
    const selectedTripId = selectedTrip?.id
    // Show pickup and drop-off markers for the selected trip.
    useEffect(() => {
        const map = mapRef.current
        if (!map) return

        // Remove the previous trip's endpoint markers.
        markersRef.current.forEach((marker) => marker.remove())
        markersRef.current = []

        const pickup = selectedTrip?.pickup
        const dropoff = selectedTrip?.dropoff

        if (
            !selectedTrip ||
            pickup?.latitude == null ||
            pickup?.longitude == null ||
            dropoff?.latitude == null ||
            dropoff?.longitude == null
        ) {
            return
        }

        const pickupLat = Number(pickup.latitude)
        const pickupLng = Number(pickup.longitude)
        const dropoffLat = Number(dropoff.latitude)
        const dropoffLng = Number(dropoff.longitude)

        if (
            ![pickupLat, pickupLng, dropoffLat, dropoffLng].every(Number.isFinite)
        ) {
            return
        }

        const pickupMarker = locationMarker('pickup', selectedTrip.id)
            .setLngLat([pickupLng, pickupLat])
            .setPopup(stopPopup('Pickup', pickup))
            .addTo(map)

        const dropoffMarker = locationMarker('dropoff', selectedTrip.id)
            .setLngLat([dropoffLng, dropoffLat])
            .setPopup(stopPopup('Drop-off', dropoff))
            .addTo(map)

        markersRef.current = [pickupMarker, dropoffMarker]

        return () => {
            pickupMarker.remove()
            dropoffMarker.remove()
            markersRef.current = []
        }
    }, [selectedTripId, pickupLat, pickupLng, dropoffLat, dropoffLng])

    // Focus the camera on the selected trip.
    const currentLat = selectedTrip?.currentLatitude
    const currentLng = selectedTrip?.currentLongitude
    const pickupVerified = selectedTrip?.pickupVerified

    useEffect(() => {
        const map = mapRef.current

        if (!map || !selectedTripId) {
            cameraFocusRef.current = null
            return
        }

        const points: [number, number][] = []

        // Current vehicle location
        if (
            currentLat != null &&
            currentLng != null &&
            Number.isFinite(Number(currentLat)) &&
            Number.isFinite(Number(currentLng))
        ) {
            points.push([Number(currentLng), Number(currentLat)])
        }

        // After pickup, frame the driver and remaining stop.
        if (
            !pickupVerified &&
            pickupLat != null &&
            pickupLng != null &&
            Number.isFinite(Number(pickupLat)) &&
            Number.isFinite(Number(pickupLng))
        ) {
            points.push([Number(pickupLng), Number(pickupLat)])
        }

        // Dropoff location
        if (
            dropoffLat != null &&
            dropoffLng != null &&
            Number.isFinite(Number(dropoffLat)) &&
            Number.isFinite(Number(dropoffLng))
        ) {
            points.push([Number(dropoffLng), Number(dropoffLat)])
        }

        if (points.length === 0) return

        // Refit for a different trip, a new leg, or the first driver fix.
        const focusKey = `${selectedTripId}:${Boolean(pickupVerified)}:${currentLat != null && currentLng != null}`

        if (cameraFocusRef.current === focusKey) return

        const focusCamera = () => {
            if (points.length === 1) {
                map.easeTo({
                    center: points[0],
                    zoom: 16,
                    duration: 1000,
                    essential: true,
                })
            } else {
                const bounds = new maplibregl.LngLatBounds()

                points.forEach(point => bounds.extend(point))

                const { clientWidth, clientHeight } = map.getContainer()
                const padding = Math.min(80, Math.round(Math.min(clientWidth, clientHeight) * 0.15))
                map.fitBounds(bounds, {
                    padding,
                    maxZoom: 16,
                    duration: 1000,
                })
            }

            cameraFocusRef.current = focusKey
        }

        if (map.loaded()) {
            focusCamera()
        } else {
            map.once('load', focusCamera)
            return () => {
                map.off('load', focusCamera)
            }
        }
    }, [selectedTripId, currentLat, currentLng, pickupLat, pickupLng, dropoffLat, dropoffLng, pickupVerified])

    useEffect(() => {
        const map = mapRef.current
        if (!map) return
        const draw = () => ensureLine(map).setData(lineData(routeCoordinates))
        if (map.isStyleLoaded()) draw()
        else map.once('load', draw)
        return () => { map.off('load', draw) }
    }, [routeCoordinates])

    return (
        <div
            ref={mapContainer}
            className="h-full w-full"
        />
    )
}
function lineData(coordinates: [number, number][]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
    return {
        type: 'FeatureCollection',
        features: coordinates.length < 2 ? [] : [{
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates },
        }],
    }
}

function ensureLine(map: maplibregl.Map) {
    const id = 'live-road-route'
    const source = map.getSource<maplibregl.GeoJSONSource>(id)
    if (source) return source
    map.addSource(id, { type: 'geojson', data: lineData([]) })
    map.addLayer({
        id,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': MAP_COLORS.route, 'line-width': 5 },
    })
    return map.getSource<maplibregl.GeoJSONSource>(id)!
}
