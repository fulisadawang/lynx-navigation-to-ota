import type { ReactNode } from '@lynx-js/react'

export interface LynxMapMarkerNativePosition {
  latitude: number
  longitude: number
}

export interface LynxMapMarkerClickDetail {
  id: string
  markerId?: string
  latitude: number
  longitude: number
}

export interface LynxMapMarkerNativeElementProps {
  id?: string
  'marker-id'?: string
  flatten?: boolean
  className?: string
  style?: Record<string, string | number>
  position?: LynxMapMarkerNativePosition
  coordinate?: LynxMapMarkerNativePosition
  anchor?: [number, number] | { x: number; y: number }
  'z-index'?: number
  alpha?: number
  opacity?: number
  'enable-click'?: boolean
  draggable?: boolean
  selected?: boolean
  bindclickmarker?: (event: { detail: LynxMapMarkerClickDetail }) => void
  children?: ReactNode
}

export interface LynxMarkdownStyleMap {
  normalText?: Record<string, unknown>
  h1?: Record<string, unknown>
  h2?: Record<string, unknown>
  h3?: Record<string, unknown>
  h4?: Record<string, unknown>
  h5?: Record<string, unknown>
  h6?: Record<string, unknown>
  link?: Record<string, unknown>
  inlineCode?: Record<string, unknown>
  codeBlock?: Record<string, unknown>
  quote?: Record<string, unknown>
  quoteBorderLine?: Record<string, unknown>
  orderedList?: Record<string, unknown>
  orderedListNumber?: Record<string, unknown>
  unorderedList?: Record<string, unknown>
  unorderedListMarker?: Record<string, unknown>
  listItem?: Record<string, unknown>
  table?: Record<string, unknown>
  tableHeader?: Record<string, unknown>
  tableCell?: Record<string, unknown>
  split?: Record<string, unknown>
  typewriterCursor?: Record<string, unknown>
  bold?: Record<string, unknown>
  italic?: Record<string, unknown>
  [key: string]: Record<string, unknown> | undefined
}

export interface LynxMarkdownNativeElementProps {
  id?: string
  className?: string
  style?: Record<string, string | number>
  content?: string
  'content-id'?: string
  'content-complete'?: boolean
  'animation-type'?: 'none' | 'typewriter' | 'line-expand'
  'animation-velocity'?: number
  'animation-frame-rate'?: number
  'initial-animation-step'?: number
  'typewriter-dynamic-height'?: boolean
  'typewriter-height-transition-duration'?: number
  'typewriter-height-transition-prefetch'?: boolean
  'text-selection'?: boolean
  'selection-background-color'?: string
  'selection-handle-color'?: string
  'selection-handle-size'?: number
  'markdown-style'?: LynxMarkdownStyleMap
  'markdown-max-height'?: number
  'text-maxline'?: number
  'allow-break-around-punctuation'?: boolean
  bindparseend?: (event: { detail?: Record<string, unknown> }) => void
  bindlayout?: (event: { detail?: Record<string, unknown> }) => void
  bindlink?: (event: { detail?: { url?: string; content?: string } }) => void
  bindanimationstep?: (event: {
    detail?: { animationStep?: number; maxAnimationStep?: number }
  }) => void
  children?: ReactNode
}

declare global {
  const NativeModules: {
    LynxMapLocationModule: {
      getCurrentLocation(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      startLocation(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      stopLocation(callback: (result: { code: number; message?: string; data?: any }) => void): void
      getAuthorizationStatus(
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
    }
    LynxMapSearchModule: {
      searchPOI(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      reverseGeocode(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      geocode(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      searchRoute(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      searchTransit(
        optionsJSON: string,
        callback: (result: { code: number; message?: string; data?: any }) => void,
      ): void
      cancelSearch(callback: (result: { code: number; message?: string; data?: any }) => void): void
    }
  }

  namespace JSX {
    interface IntrinsicElements {
      'lynx-map-marker': LynxMapMarkerNativeElementProps
      markdown: LynxMarkdownNativeElementProps
    }
  }
}

declare module '@lynx-js/types' {
  interface IntrinsicElements {
    'lynx-map-marker': LynxMapMarkerNativeElementProps
    markdown: LynxMarkdownNativeElementProps
  }
}
