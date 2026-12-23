/**
 * Ambient declarations for Lynx PAPI globals stubbed in ported upstream
 * canvas unit tests (`packages/runtime/src/lib/types/lynx.ts` subset).
 */
declare global {
  var __GetElementUniqueID: (...args: any[]) => any;
  var __SetAttribute: (...args: any[]) => any;
  var __AddInlineStyle: (...args: any[]) => any;
  var __SetInlineStyles: (...args: any[]) => any;
  var __AddEvent: (...args: any[]) => any;
  var __SetDataset: (...args: any[]) => any;
  var __InvokeUIMethod: (...args: any[]) => any;
}

export {};
