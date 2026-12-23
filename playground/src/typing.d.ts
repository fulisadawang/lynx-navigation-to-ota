// Copyright (c) 2025 TikTok Pte. Ltd.
// Licensed under the Apache License Version 2.0 that can be found in the
// LICENSE file in the root directory of this source tree.
import type { StandardProps } from '@lynx-js/types';

declare module '@lynx-js/types' {
  interface IntrinsicElements {
    canvas: StandardProps & {
      'canvas-id'?: string;
      width?: number | string;
      height?: number | string;
    };
  }
}

declare let NativeModules: {
  LynxShellModule: {
    open(
      route: string,
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    close(callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void): void;
    back(
      delta: number,
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    popTo(
      routeKey: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    popToWithOptions(
      routeKey: string,
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    closeAll(callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void): void;
    closeAllWithOptions(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    reLaunch(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    redirect(
      route: string,
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    getNavigationState(
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    setBackGestureEnabled(
      enabled: boolean,
      callback: (result: {
        code: number;
        message?: string;
        data?: { backGestureEnabled: boolean; affectedCount: number };
      }) => void,
    ): void;
    closeWithResult(
      resultJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    consumeNavigationResult(
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    emitToNative(
      eventName: string,
      payload: Record<string, unknown>,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    broadcast(
      eventName: string,
      payload: Record<string, unknown>,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    /** 宿主 App 语言；null 清除 App 覆盖并恢复跟随系统。 */
    setLocale(
      locale: 'zh-CN' | 'en-US' | 'system' | null,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    getLocale(
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    sendToPage(
      targetPageId: string,
      eventName: string,
      payload: Record<string, unknown>,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    /**
     * 预取 Bundle 字节并返回一次性 token；不会提前创建原生页面或 LynxView。
     */
    prepareRoute(
      route: string,
      optionsJSON: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    cancelPreparedRoute(
      token: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    /**
     * 只发送业务 ready；共享元素坐标与动画 progress 均由原生宿主管理。
     */
    markTransitionReady(
      transactionID: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    /** 后台 JS 的 OTA 业务健康信号，不等同于动画 ready。 */
    markOtaHealthy?: (callback: (result: { code: number; message: string; data?: { confirmed: boolean; releaseId?: string; reason?: 'not_candidate' } }) => void) => void;
    getTransitionState(
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ): void;
    setStorageItem(key: string, value: string): void;
    getStorageItem(key: string, callback: (value: string) => void): void;
    removeStorageItem(key: string): void;
    clearStorage(): void;
    getAppInfo(callback: (value: Record<string, unknown>) => void): void;
    /** Android Router OTA 扩展：按 appId 直接删除磁盘中的下载 Bundle。 */
    deleteOtaBundles?: (
      lynxAppId: string,
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ) => void;
    /** Android Router OTA 扩展：直接删除所有 appId 的下载 Bundle。 */
    deleteAllOtaBundles?: (
      callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void,
    ) => void;
    chooseMedia(optionsJSON: string, callback: (result: any) => void): void;
    uploadFile(optionsJSON: string, callback: (result: any) => void): void;
    uploadImage(optionsJSON: string, callback: (result: any) => void): void;
    downloadFile(optionsJSON: string, callback: (result: any) => void): void;
    saveDataURL(optionsJSON: string, callback: (result: any) => void): void;
  };
  LynxMapLocationModule: {
    getCurrentLocation(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    startLocation(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    stopLocation(
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    getAuthorizationStatus(
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
  };
  LynxMapSearchModule: {
    searchPOI(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    reverseGeocode(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    geocode(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    searchRoute(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    searchTransit(
      optionsJSON: string,
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
    cancelSearch(
      callback: (result: { code: number; message?: string; data?: any }) => void,
    ): void;
  };
  /** 仅 Debug 构建注册；Release 页面中该字段不存在。 */
  LynxDebugModule?: {
    getSnapshot(callback: (snapshotJSON: string) => void): void;
    clear(callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void): void;
    open(callback: (result: { code: number; message?: string; msg?: string; data?: any }) => void): void;
  };
};

declare module '@lynx-js/types' {
  interface GlobalProps {
    preferredTheme?: string;
    theme: string;
    isNotchScreen: boolean;
    locale?: string;
    language?: string;
    appLocale?: string | null;
    appLocaleOverride?: string | null;
    appLanguage?: string;
    systemLocale?: string;
    localeRevision?: number;
    localeSource?: string;
    localeStatus?: string;
    direction?: string;
    viewportWidth?: number;
    viewportHeight?: number;
    layoutRevision?: number;
    __lynxShellLocale?: Record<string, unknown>;
    __lynxShellLayout?: Record<string, unknown>;
  }

  interface InputProps {
    value?: string;
    defaultValue?: string;
  }
}
