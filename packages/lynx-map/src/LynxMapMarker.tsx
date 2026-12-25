import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
} from '@lynx-js/react'
import './map-elements.d.ts'
import type { LynxMapMarkerClickDetail } from './map-elements.d.ts'
import {
  DEFAULT_MARKER_ANCHOR,
  buildMarkerDomId,
  invokeRefreshMarker,
  normalizeMarkerAlpha,
  normalizeMarkerAnchor,
  normalizeMarkerPosition,
  normalizeMarkerProps,
  normalizeMarkerZIndex,
  resolveLynxRuntime,
  type LynxMapMarkerHandle,
  type LynxMapMarkerPosition,
  type LynxMapMarkerRefreshResult,
  type NormalizedLynxMapMarkerProps,
} from './marker-utils.js'

export interface LynxMapMarkerProps {
  id: string
  position: LynxMapMarkerPosition
  /** 图标锚点 [anchorX, anchorY]，取值 0..1，默认 [0.5, 1]（底部居中指向坐标点）。 */
  anchor?: [number, number]
  zIndex?: number
  alpha?: number
  enableClick?: boolean
  draggable?: boolean
  selected?: boolean
  onClickMarker?: (detail: LynxMapMarkerClickDetail) => void
  children?: ReactNode
  className?: string
  style?: Record<string, string | number>
}

export {
  DEFAULT_MARKER_ANCHOR,
  buildMarkerDomId,
  invokeRefreshMarker,
  normalizeMarkerAlpha,
  normalizeMarkerAnchor,
  normalizeMarkerPosition,
  normalizeMarkerProps,
  normalizeMarkerZIndex,
  resolveLynxRuntime,
}

export type {
  LynxMapMarkerClickDetail,
  LynxMapMarkerHandle,
  LynxMapMarkerPosition,
  LynxMapMarkerRefreshResult,
  NormalizedLynxMapMarkerProps,
}

export const LynxMapMarker: ForwardRefExoticComponent<LynxMapMarkerProps & RefAttributes<LynxMapMarkerHandle>> = forwardRef<LynxMapMarkerHandle, LynxMapMarkerProps>(
  (props, ref) => {
    const normalized = useMemo(
      () =>
        normalizeMarkerProps({
          id: props.id,
          position: props.position,
          anchor: props.anchor,
          zIndex: props.zIndex,
          alpha: props.alpha,
          enableClick: props.enableClick,
          draggable: props.draggable,
          selected: props.selected,
        }),
      [
        props.id,
        props.position,
        props.anchor,
        props.zIndex,
        props.alpha,
        props.enableClick,
        props.draggable,
        props.selected,
      ],
    )

    useImperativeHandle(
      ref,
      () => ({
        refreshMarker: () => invokeRefreshMarker(normalized.domId),
      }),
      [normalized.domId],
    )

    const handleClickMarker = useCallback(
      (event: { detail?: Partial<LynxMapMarkerClickDetail> }) => {
        'background only'
        if (!props.onClickMarker) return
        const detail = event?.detail
        props.onClickMarker({
          id: detail?.id ?? detail?.markerId ?? normalized.markerId,
          markerId: detail?.markerId ?? detail?.id ?? normalized.markerId,
          latitude:
            typeof detail?.latitude === 'number'
              ? detail.latitude
              : normalized.position.latitude,
          longitude:
            typeof detail?.longitude === 'number'
              ? detail.longitude
              : normalized.position.longitude,
        })
      },
      [props.onClickMarker, normalized.markerId, normalized.position],
    )

    return (
      <lynx-map-marker
        flatten={false}
        id={normalized.domId}
        marker-id={normalized.markerId}
        className={props.className}
        style={props.style}
        position={normalized.position}
        anchor={normalized.anchor}
        z-index={normalized.zIndex}
        alpha={normalized.alpha}
        enable-click={normalized.enableClick}
        draggable={normalized.draggable}
        selected={normalized.selected}
        bindclickmarker={handleClickMarker}
      >
        {props.children}
      </lynx-map-marker>
    )
  },
)
