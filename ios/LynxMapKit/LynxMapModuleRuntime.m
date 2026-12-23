#import "LynxMapModuleRuntime.h"

#import "NativeElements/LynxMapElementContract.h"
#import "NativeElements/LynxMapMarkerUI.h"
#import "NativeElements/LynxMapUI.h"
#import "NativeElements/Providers/LynxAMapProviderAdapter.h"

#import <AMapFoundationKit/AMapServices.h>
#import <AMapLocationKit/AMapLocationManager.h>
#if __has_include(<AMapSearchKit/AMapSearchAPI.h>)
#import <AMapSearchKit/AMapSearchAPI.h>
#endif
#if __has_include(<MAMapKit/MAMapView.h>)
#import <MAMapKit/MAMapView.h>
#endif
#import <Lynx/LynxConfig.h>

@implementation LynxMapModuleRuntime

+ (void)installAdapterFactory {
  [LynxMapProviderRegistry setAdapterFactory:^id<LynxMapProviderAdapter> {
    return [[LynxAMapProviderAdapter alloc] init];
  }];
}

+ (void)bootstrapWithAPIKey:(NSString *)apiKey privacyAgreed:(BOOL)privacyAgreed {
  [self installAdapterFactory];
  [self configureAMapWithAPIKey:apiKey privacyAgreed:privacyAgreed];
}

+ (void)configureAMapWithAPIKey:(NSString *)apiKey privacyAgreed:(BOOL)privacyAgreed {
  [self installAdapterFactory];
  NSString *usableKey =
      ([apiKey isKindOfClass:NSString.class] && apiKey.length > 0 &&
       [apiKey rangeOfString:@"$("].location == NSNotFound)
          ? apiKey
          : nil;
  if (privacyAgreed) {
#if __has_include(<MAMapKit/MAMapView.h>)
    [MAMapView updatePrivacyShow:AMapPrivacyShowStatusDidShow
                     privacyInfo:AMapPrivacyInfoStatusDidContain];
    [MAMapView updatePrivacyAgree:AMapPrivacyAgreeStatusDidAgree];
#endif
    [AMapLocationManager updatePrivacyShow:AMapPrivacyShowStatusDidShow
                               privacyInfo:AMapPrivacyInfoStatusDidContain];
    [AMapLocationManager updatePrivacyAgree:AMapPrivacyAgreeStatusDidAgree];
#if __has_include(<AMapSearchKit/AMapSearchAPI.h>)
    [AMapSearchAPI updatePrivacyShow:AMapPrivacyShowStatusDidShow
                         privacyInfo:AMapPrivacyInfoStatusDidContain];
    [AMapSearchAPI updatePrivacyAgree:AMapPrivacyAgreeStatusDidAgree];
#endif
    if (usableKey != nil) {
      [AMapServices sharedServices].apiKey = usableKey;
      [AMapServices sharedServices].enableHTTPS = YES;
    }
  } else {
    // 隐私未同意前绝不写入 AMapServices.apiKey，也不提前标记已展示/已同意。
#if __has_include(<MAMapKit/MAMapView.h>)
    [MAMapView updatePrivacyAgree:AMapPrivacyAgreeStatusNotAgree];
#endif
    [AMapLocationManager updatePrivacyAgree:AMapPrivacyAgreeStatusNotAgree];
#if __has_include(<AMapSearchKit/AMapSearchAPI.h>)
    [AMapSearchAPI updatePrivacyAgree:AMapPrivacyAgreeStatusNotAgree];
#endif
  }
  LynxMapProviderConfiguration *current = [LynxMapProviderRegistry defaultConfiguration];
  NSString *storedKey = usableKey ?: current.providerKey;
  LynxMapProviderConfiguration *configuration =
      [[LynxMapProviderConfiguration alloc] initWithProviderKey:storedKey
                                                  privacyAgreed:privacyAgreed
                                                  initialCamera:current.initialCamera];
  [LynxMapProviderRegistry setDefaultConfiguration:configuration];
}

+ (BOOL)isAMapPrivacyAgreed {
  return [LynxMapProviderRegistry defaultConfiguration].privacyAgreed;
}

+ (void)updateAMapPrivacyAgreed:(BOOL)privacyAgreed {
  LynxMapProviderConfiguration *current = [LynxMapProviderRegistry defaultConfiguration];
  [self configureAMapWithAPIKey:current.providerKey privacyAgreed:privacyAgreed];
}

+ (void)registerModulesIntoConfig:(LynxConfig *)config {
  Class locationModuleClass = NSClassFromString(@"LynxMapLocationModule");
  if (locationModuleClass != Nil) {
    [config registerModule:locationModuleClass];
  }
  Class searchModuleClass = NSClassFromString(@"LynxMapSearchModule");
  if (searchModuleClass != Nil) {
    [config registerModule:searchModuleClass];
  }
}

+ (void)registerUIElementsIntoConfig:(LynxConfig *)config {
  [config registerUI:LynxMapUI.class withName:@"lynx-map"];
  [config registerUI:LynxMapMarkerUI.class withName:@"lynx-map-marker"];
}

@end
