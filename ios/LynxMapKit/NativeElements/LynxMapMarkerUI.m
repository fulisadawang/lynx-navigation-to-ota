#import "LynxMapMarkerUI.h"

#import "LynxMapElementContract.h"

#import <Lynx/LynxEvent.h>
#import <Lynx/LynxEventEmitter.h>
#import <Lynx/LynxPropsProcessor.h>
#import <Lynx/LynxUIMethodProcessor.h>

#import <QuartzCore/QuartzCore.h>
#import <UIKit/UIKit.h>
#import <math.h>

static const NSTimeInterval LynxMapMarkerDelayedRetryIntervalSeconds = 0.12;
static const CGFloat LynxMapMarkerMaximumSnapshotDimension = 2048.0;

static BOOL LynxMapMarkerReadFiniteDouble(id object, double *output) {
  if (![object isKindOfClass:[NSNumber class]]) {
    return NO;
  }
  double value = [object doubleValue];
  if (!isfinite(value)) {
    return NO;
  }
  if (output != NULL) {
    *output = value;
  }
  return YES;
}

static BOOL LynxMapMarkerParseAnchor(id object, CGPoint *output) {
  double x = 0.5;
  double y = 1.0;
  if ([object isKindOfClass:[NSArray class]]) {
    NSArray *array = (NSArray *)object;
    if (array.count < 2 ||
        !LynxMapMarkerReadFiniteDouble(array[0], &x) ||
        !LynxMapMarkerReadFiniteDouble(array[1], &y)) {
      return NO;
    }
  } else if ([object isKindOfClass:[NSDictionary class]]) {
    NSDictionary *dictionary = (NSDictionary *)object;
    if (!LynxMapMarkerReadFiniteDouble(dictionary[@"x"], &x) ||
        !LynxMapMarkerReadFiniteDouble(dictionary[@"y"], &y)) {
      return NO;
    }
  } else {
    return NO;
  }
  if (output != NULL) {
    output->x = (CGFloat)MIN(MAX(x, 0.0), 1.0);
    output->y = (CGFloat)MIN(MAX(y, 0.0), 1.0);
  }
  return YES;
}

@implementation LynxMapMarkerUI {
  NSString *_explicitMarkerId;
  NSString *_propMarkerId;
  LynxMapCoordinate *_coordinate;
  CGPoint _anchor;
  NSInteger _zIndex;
  CGFloat _alpha;
  BOOL _clickEnabled;
  BOOL _draggable;
  BOOL _selected;
  UIImage *_snapshotImage;
  dispatch_block_t _pendingSnapshotTask;
  dispatch_block_t _pendingRetrySnapshotTask;
  BOOL _destroyed;
}

- (instancetype)init {
  self = [super init];
  if (self != nil) {
    _anchor = CGPointMake(0.5, 1.0);
    _zIndex = 0;
    _alpha = 1.0;
    _clickEnabled = YES;
    _draggable = NO;
    _selected = NO;
  }
  return self;
}

- (UIView *)createView {
  UIView *view = [[UIView alloc] initWithFrame:CGRectZero];
  view.backgroundColor = UIColor.clearColor;
  view.opaque = NO;
  view.clipsToBounds = NO;
  view.userInteractionEnabled = NO;
  return view;
}

- (NSString *)markerIdentifier {
  if (_explicitMarkerId.length > 0) {
    return _explicitMarkerId;
  }
  if (_propMarkerId.length > 0) {
    return _propMarkerId;
  }
  if (self.idSelector.length > 0) {
    return self.idSelector;
  }
  return [NSString stringWithFormat:@"%ld", (long)self.sign];
}

- (nullable LynxMapCoordinate *)markerCoordinate {
  return _coordinate;
}

- (BOOL)clickEnabled {
  return _clickEnabled;
}

- (nullable UIImage *)snapshotImage {
  return _snapshotImage;
}

#pragma mark - Props

LYNX_PROP_SETTER("marker-id", setMarkerId, NSString *) {
  if (requestReset || ![value isKindOfClass:[NSString class]] || value.length == 0) {
    _explicitMarkerId = nil;
  } else if (value.length > LynxMapMaximumIdentifierLength) {
    _explicitMarkerId = [[value substringToIndex:LynxMapMaximumIdentifierLength] copy];
  } else {
    _explicitMarkerId = [value copy];
  }
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("id", setPropMarkerId, NSString *) {
  if (requestReset || ![value isKindOfClass:[NSString class]] || value.length == 0) {
    _propMarkerId = nil;
  } else if (value.length > LynxMapMaximumIdentifierLength) {
    _propMarkerId = [[value substringToIndex:LynxMapMaximumIdentifierLength] copy];
  } else {
    _propMarkerId = [value copy];
  }
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("position", setPosition, id) {
  [self applyCoordinateValue:value requestReset:requestReset];
}

LYNX_PROP_SETTER("coordinate", setCoordinate, id) {
  [self applyCoordinateValue:value requestReset:requestReset];
}

- (void)applyCoordinateValue:(id)value requestReset:(BOOL)requestReset {
  if (requestReset || value == nil || value == [NSNull null]) {
    _coordinate = nil;
    [self notifyParentMarkerDidUpdate];
    return;
  }
  NSError *error = nil;
  LynxMapCoordinate *coordinate = [LynxMapCoordinate coordinateWithObject:value error:&error];
  if (coordinate == nil) {
    return;
  }
  _coordinate = coordinate;
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("anchor", setAnchor, id) {
  if (requestReset || value == nil || value == [NSNull null]) {
    _anchor = CGPointMake(0.5, 1.0);
    [self notifyParentMarkerDidUpdate];
    return;
  }
  CGPoint parsedAnchor = CGPointMake(0.5, 1.0);
  if (!LynxMapMarkerParseAnchor(value, &parsedAnchor)) {
    return;
  }
  _anchor = parsedAnchor;
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("z-index", setZIndex, CGFloat) {
  if (requestReset || !isfinite((double)value)) {
    _zIndex = 0;
  } else {
    NSInteger rounded = (NSInteger)llround((double)value);
    _zIndex = MIN(MAX(rounded, -LynxMapMaximumZIndexMagnitude), LynxMapMaximumZIndexMagnitude);
  }
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("alpha", setMarkerAlpha, CGFloat) {
  [self applyAlphaValue:value requestReset:requestReset];
}

LYNX_PROP_SETTER("opacity", setOpacity, CGFloat) {
  // 覆盖基类 LynxUI 的 opacity setter，避免 view.layer.opacity 与 MAAnnotationView.alpha 双重叠加。
  [self applyAlphaValue:value requestReset:requestReset];
}

- (void)applyAlphaValue:(CGFloat)value requestReset:(BOOL)requestReset {
  if (requestReset || !isfinite((double)value)) {
    _alpha = 1.0;
  } else {
    _alpha = (CGFloat)MIN(MAX((double)value, 0.0), 1.0);
  }
  self.view.layer.opacity = 1.0;
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("enable-click", setEnableClick, BOOL) {
  _clickEnabled = requestReset ? YES : value;
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("draggable", setDraggable, BOOL) {
  _draggable = requestReset ? NO : value;
  [self notifyParentMarkerDidUpdate];
}

LYNX_PROP_SETTER("selected", setSelected, BOOL) {
  BOOL nextSelected = requestReset ? NO : value;
  BOOL changed = (_selected != nextSelected);
  _selected = nextSelected;
  [self notifyParentMarkerDidUpdate];
  if (changed) {
    // 选中态变化通常伴随子 JSX 配色/边框切换（尺寸可能不变），主动合并补拍保证视觉即时刷新。
    [self scheduleSnapshotCaptureWithDelayedRetry:YES];
  }
}

#pragma mark - UI Methods

LYNX_UI_METHOD(refreshMarker) {
  (void)params;
  if (_destroyed) {
    if (callback != nil) {
      callback(kUIMethodInvalidStateError, @{
        @"ok" : @NO,
        @"width" : @0,
        @"height" : @0,
      });
    }
    return;
  }

  if (_pendingSnapshotTask != nil) {
    dispatch_block_cancel(_pendingSnapshotTask);
    _pendingSnapshotTask = nil;
  }

  UIImage *captured = [self captureSnapshotNowAndNotify:YES];
  [self scheduleDelayedRetrySnapshot];

  CGSize size = captured != nil ? captured.size : self.view.bounds.size;
  if (callback != nil) {
    callback(kUIMethodSuccess, @{
      @"ok" : @YES,
      @"width" : @(size.width),
      @"height" : @(size.height),
    });
  }
}

#pragma mark - Lifecycle & Layout Hooks

- (void)onNodeReady {
  [super onNodeReady];
  [self scheduleSnapshotCaptureWithDelayedRetry:YES];
}

- (void)propsDidUpdate {
  [super propsDidUpdate];
  [self scheduleSnapshotCaptureWithDelayedRetry:NO];
}

- (void)updateFrame:(CGRect)frame
            withPadding:(UIEdgeInsets)padding
                 border:(UIEdgeInsets)border
                 margin:(UIEdgeInsets)margin
    withLayoutAnimation:(BOOL)with {
  [super updateFrame:frame
         withPadding:padding
              border:border
              margin:margin
 withLayoutAnimation:with];
  [self scheduleSnapshotCaptureWithDelayedRetry:YES];
}

- (void)finishLayoutOperation {
  [super finishLayoutOperation];
  [self scheduleSnapshotCaptureWithDelayedRetry:NO];
}

- (void)layoutDidFinished {
  [super layoutDidFinished];
  [self scheduleSnapshotCaptureWithDelayedRetry:YES];
}

- (void)insertChild:(LynxUI *)child atIndex:(NSInteger)index {
  [super insertChild:child atIndex:index];
  [self scheduleSnapshotCaptureWithDelayedRetry:YES];
}

- (void)removeChild:(LynxUI *)child atIndex:(NSInteger)index {
  [super removeChild:child atIndex:index];
  [self scheduleSnapshotCaptureWithDelayedRetry:YES];
}

- (void)onNodeRemoved {
  _destroyed = YES;
  [self cancelPendingSnapshots];
  self.markerDelegate = nil;
  [super onNodeRemoved];
}

- (void)dealloc {
  [self cancelPendingSnapshots];
}

#pragma mark - Snapshot & Model

- (void)scheduleSnapshotCaptureWithDelayedRetry:(BOOL)withDelayedRetry {
  if (_destroyed) {
    return;
  }
  if (_pendingSnapshotTask != nil) {
    dispatch_block_cancel(_pendingSnapshotTask);
    _pendingSnapshotTask = nil;
  }
  __weak LynxMapMarkerUI *weakSelf = self;
  dispatch_block_t task = dispatch_block_create(0, ^{
    LynxMapMarkerUI *strongSelf = weakSelf;
    if (strongSelf == nil || strongSelf->_destroyed) {
      return;
    }
    strongSelf->_pendingSnapshotTask = nil;
    [strongSelf captureSnapshotNowAndNotify:YES];
  });
  _pendingSnapshotTask = task;
  dispatch_async(dispatch_get_main_queue(), task);

  if (withDelayedRetry) {
    [self scheduleDelayedRetrySnapshot];
  }
}

- (void)scheduleDelayedRetrySnapshot {
  if (_destroyed) {
    return;
  }
  if (_pendingRetrySnapshotTask != nil) {
    dispatch_block_cancel(_pendingRetrySnapshotTask);
    _pendingRetrySnapshotTask = nil;
  }
  __weak LynxMapMarkerUI *weakSelf = self;
  dispatch_block_t retryTask = dispatch_block_create(0, ^{
    LynxMapMarkerUI *strongSelf = weakSelf;
    if (strongSelf == nil || strongSelf->_destroyed) {
      return;
    }
    strongSelf->_pendingRetrySnapshotTask = nil;
    [strongSelf captureSnapshotNowAndNotify:YES];
  });
  _pendingRetrySnapshotTask = retryTask;
  dispatch_after(
      dispatch_time(DISPATCH_TIME_NOW,
                    (int64_t)(LynxMapMarkerDelayedRetryIntervalSeconds * NSEC_PER_SEC)),
      dispatch_get_main_queue(), retryTask);
}

- (void)cancelPendingSnapshots {
  if (_pendingSnapshotTask != nil) {
    dispatch_block_cancel(_pendingSnapshotTask);
    _pendingSnapshotTask = nil;
  }
  if (_pendingRetrySnapshotTask != nil) {
    dispatch_block_cancel(_pendingRetrySnapshotTask);
    _pendingRetrySnapshotTask = nil;
  }
}

- (nullable UIImage *)captureSnapshotNowAndNotify:(BOOL)shouldNotify {
  if (_destroyed) {
    return nil;
  }
  UIView *hostView = self.view;
  if (hostView == nil) {
    return nil;
  }
  if ((hostView.bounds.size.width <= 0 || hostView.bounds.size.height <= 0) &&
      self.updatedFrame.size.width > 0 && self.updatedFrame.size.height > 0) {
    hostView.frame = self.updatedFrame;
  }
  [hostView layoutIfNeeded];

  CGSize size = hostView.bounds.size;
  if (!isfinite((double)size.width) || !isfinite((double)size.height) ||
      size.width <= 0.0 || size.height <= 0.0 ||
      size.width > LynxMapMarkerMaximumSnapshotDimension ||
      size.height > LynxMapMarkerMaximumSnapshotDimension) {
    return nil;
  }

  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = UIScreen.mainScreen.scale;
  format.opaque = NO;
  UIGraphicsImageRenderer *renderer =
      [[UIGraphicsImageRenderer alloc] initWithSize:size format:format];
  UIImage *image = [renderer imageWithActions:^(UIGraphicsImageRendererContext *rendererContext) {
    CGContextRef cgContext = rendererContext.CGContext;
    CALayer *bgLayer = self.backgroundManager.backgroundLayer;
    CALayer *borderLayer = self.backgroundManager.borderLayer;
    // 若样式直接写在 `<lynx-map-marker>` 节点本身上，Lynx 会将其 backgroundLayer/borderLayer
    // 挂到父容器 layer；按层级补绘确保无论样式写在自身还是子 `<view>` 均完整呈现。
    if (bgLayer != nil && !bgLayer.hidden && bgLayer.superlayer != hostView.layer) {
      CGContextSaveGState(cgContext);
      [bgLayer renderInContext:cgContext];
      CGContextRestoreGState(cgContext);
    }
    CGContextSaveGState(cgContext);
    [hostView.layer renderInContext:cgContext];
    CGContextRestoreGState(cgContext);
    if (borderLayer != nil && !borderLayer.hidden && borderLayer.superlayer != hostView.layer) {
      CGContextSaveGState(cgContext);
      [borderLayer renderInContext:cgContext];
      CGContextRestoreGState(cgContext);
    }
  }];

  if (image != nil) {
    _snapshotImage = image;
    if (shouldNotify) {
      [self notifyParentMarkerDidUpdate];
    }
  }
  return image;
}

- (nullable LynxMapMarker *)buildMarkerModel {
  if (_destroyed || _coordinate == nil) {
    return nil;
  }
  if (_snapshotImage == nil) {
    [self captureSnapshotNowAndNotify:NO];
  }
  if (_snapshotImage == nil) {
    return nil;
  }
  return [[LynxMapMarker alloc] initWithIdentifier:self.markerIdentifier
                                        coordinate:_coordinate
                               customSnapshotImage:_snapshotImage
                                      customAnchor:_anchor
                                   hasCustomAnchor:YES
                                           visible:YES
                                          selected:_selected
                                         draggable:_draggable
                                      clickEnabled:_clickEnabled
                                             alpha:_alpha
                                            zIndex:_zIndex];
}

- (void)emitClickMarkerWithCoordinate:(nullable LynxMapCoordinate *)coordinate {
  if (_destroyed || !_clickEnabled) {
    return;
  }
  LynxEventEmitter *eventEmitter = self.context.eventEmitter;
  if (eventEmitter == nil) {
    return;
  }
  LynxMapCoordinate *resolvedCoordinate = coordinate ?: _coordinate;
  NSString *markerId = self.markerIdentifier;
  NSMutableDictionary *params = [NSMutableDictionary dictionaryWithDictionary:@{
    @"id" : markerId,
    @"markerId" : markerId,
  }];
  if (resolvedCoordinate != nil) {
    params[@"latitude"] = @(resolvedCoordinate.latitude);
    params[@"longitude"] = @(resolvedCoordinate.longitude);
  }
  LynxCustomEvent *event = [[LynxCustomEvent alloc] initWithName:@"clickmarker"
                                                      targetSign:self.sign
                                                          params:params.copy];
  [eventEmitter sendCustomEvent:event];
}

- (void)notifyParentMarkerDidUpdate {
  if (_destroyed) {
    return;
  }
  id<LynxMapMarkerUIDelegate> delegate = self.markerDelegate;
  if (delegate != nil) {
    [delegate mapMarkerUIDidUpdate:self];
  }
}

@end
