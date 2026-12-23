// Lynx `<lynx-map-marker>` 声明式 JSX 自定义大头针 Custom Native Element。
//
// 该节点挂载在父 `LynxMapUI` 的 0x0 裁剪离屏 staging view 中，保留完整的 ReactLynx 子树排版、
// 圆角/阴影和图片加载能力，但不在地图视图上绘制残影。布局或内容变更后，通过 UIGraphicsImageRenderer
// 以 Retina 清晰度将自身 CALayer 离屏渲染为透明 UIImage，交由父 `LynxMapUI` 同步至地图标注。

#import <Lynx/LynxUI.h>

NS_ASSUME_NONNULL_BEGIN

@class LynxMapCoordinate;
@class LynxMapMarker;
@class LynxMapMarkerUI;

@protocol LynxMapMarkerUIDelegate <NSObject>

- (void)mapMarkerUIDidUpdate:(LynxMapMarkerUI *)markerUI;

@end

@interface LynxMapMarkerUI : LynxUI <UIView *>

@property(nonatomic, weak, nullable) id<LynxMapMarkerUIDelegate> markerDelegate;
@property(nonatomic, readonly, copy) NSString *markerIdentifier;
@property(nonatomic, readonly, nullable) LynxMapCoordinate *markerCoordinate;
@property(nonatomic, readonly) BOOL clickEnabled;
@property(nonatomic, readonly, nullable) UIImage *snapshotImage;

/// 生成当前声明式大头针对应的无厂商数据模型；坐标无效或快照尚未就绪时返回 nil。
- (nullable LynxMapMarker *)buildMarkerModel;

/// 派发 `clickmarker` 自定义事件给前端 `<lynx-map-marker>` 节点。
- (void)emitClickMarkerWithCoordinate:(nullable LynxMapCoordinate *)coordinate;

/// 合并调度离屏快照；`withDelayedRetry` 为 YES 时追加一次约 120ms 的可取消延迟补拍以覆盖子图层异步绘制。
- (void)scheduleSnapshotCaptureWithDelayedRetry:(BOOL)withDelayedRetry;

/// 取消所有待执行的快照与延迟补拍任务。
- (void)cancelPendingSnapshots;

@end

NS_ASSUME_NONNULL_END
