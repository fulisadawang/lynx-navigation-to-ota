import { getShellModule } from './runtime.js'
import type { NativeResult } from './types.js'

export type MediaMethod =
  | 'chooseMedia'
  | 'uploadFile'
  | 'uploadImage'
  | 'downloadFile'
  | 'saveDataURL'

export type MediaCallback<T = unknown> = (result: NativeResult<T>) => void

function invokeMedia<T = unknown>(
  method: MediaMethod,
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  getShellModule()[method](JSON.stringify(params || {}), callback as MediaCallback)
}

export function chooseMedia<T = unknown>(
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  invokeMedia('chooseMedia', params, callback)
}

export function uploadFile<T = unknown>(
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  invokeMedia('uploadFile', params, callback)
}

export function uploadImage<T = unknown>(
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  invokeMedia('uploadImage', params, callback)
}

export function downloadFile<T = unknown>(
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  invokeMedia('downloadFile', params, callback)
}

export function saveDataURL<T = unknown>(
  params: Record<string, unknown>,
  callback: MediaCallback<T>,
): void {
  invokeMedia('saveDataURL', params, callback)
}
