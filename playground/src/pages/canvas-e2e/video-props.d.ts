import type {
  BaseEvent,
  VideoErrorEventDetail,
  VideoFirstFrameEventDetail,
} from '@lynx-js/types'

declare module '@lynx-js/types' {
  interface VideoProps {
    'video-id'?: string
    'main-thread:bindfirstframe'?: (
      e: BaseEvent<'bindfirstframe', VideoFirstFrameEventDetail>,
    ) => void
    'main-thread:binderror'?: (
      e: BaseEvent<'binderror', VideoErrorEventDetail>,
    ) => void
  }
}
