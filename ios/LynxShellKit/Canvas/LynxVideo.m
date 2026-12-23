// Enhanced iOS `<video>` element: adds Video-to-Canvas frame reading via
// AVPlayerItemVideoOutput + VideoToolbox and offline `assets://` bundle URL
// resolution for Lynx 4.3 XElement's LynxUIVideo / LynxVideoView.

#import "LynxVideo.h"

#import <AVFoundation/AVFoundation.h>
#import <Lynx/LynxPropsProcessor.h>
#import <QuartzCore/QuartzCore.h>
#import <VideoToolbox/VideoToolbox.h>
#import <XElement/LynxVideoView.h>

static void *const kLynxVideoItemContext = (void *)&kLynxVideoItemContext;

#pragma mark - Local URL support for LynxVideoView

@interface LynxVideoView (LynxShellVideoURLSupport)
- (BOOL)isSupportedURL:(NSURL *)url;
@end

/// Subclass of XElement's `LynxVideoView` that also permits resolved local
/// `file://` URLs (such as app-bundled `assets://bundles/video.mp4`) in
/// addition to http/https streams.
@interface LynxShellVideoView : LynxVideoView
@end

@implementation LynxShellVideoView

- (BOOL)isSupportedURL:(NSURL *)url {
  if ([url isFileURL] && url.path.length > 0) {
    return YES;
  }
  return [super isSupportedURL:url];
}

@end

@interface LynxUIVideo (LynxVideoSuperSrc)
- (void)setSrc:(nullable NSString *)value requestReset:(BOOL)requestReset;
@end

#pragma mark - Frames

@interface LynxVideoFrames ()
- (BOOL)waitsForTransform;
@end

static CGRect LynxVideoDisplayRect(CGSize size, CGAffineTransform transform) {
  return CGRectStandardize(
      CGRectApplyAffineTransform(CGRectMake(0, 0, size.width, size.height), transform));
}

static CGSize LynxVideoDisplaySize(CGSize size, CGAffineTransform transform) {
  CGRect rect = LynxVideoDisplayRect(size, transform);
  return CGSizeMake(round(rect.size.width), round(rect.size.height));
}

@implementation LynxVideoFrames {
  NSString *_canvasId;
  AVPlayerItemVideoOutput *_output;
  CVPixelBufferRef _frame;
  CGAffineTransform _transform;
  BOOL _hasTransform;
}

- (instancetype)initWithVideoId:(NSString *)videoId {
  if ((self = [super init])) {
    _canvasId = [videoId copy];
  }
  return self;
}

- (void)dealloc {
  CVPixelBufferRelease(_frame);
}

- (NSString *)canvasId {
  return _canvasId;
}

- (void)attachTarget:(LynxCanvasTarget *)target {
}

- (void)targetDidLayOut:(LynxCanvasTarget *)target {
}

- (void)clearForTransfer {
}

- (void)setOutput:(AVPlayerItemVideoOutput *)output {
  @synchronized(self) {
    if (output == _output) return;
    _output = output;
    CVPixelBufferRelease(_frame);
    _frame = NULL;
    _hasTransform = NO;
  }
}

- (BOOL)waitsForTransform {
  @synchronized(self) {
    return _output && !_hasTransform;
  }
}

- (void)setTransform:(CGAffineTransform)transform forOutput:(AVPlayerItemVideoOutput *)output {
  @synchronized(self) {
    if (output != _output) return;
    _transform = transform;
    _hasTransform = YES;
  }
}

- (void)takeOutputAndFrameFrom:(LynxVideoFrames *)other {
  AVPlayerItemVideoOutput *output;
  CVPixelBufferRef frame;
  CGAffineTransform transform;
  BOOL hasTransform;
  @synchronized(other) {
    output = other->_output;
    frame = other->_frame ? CVPixelBufferRetain(other->_frame) : NULL;
    transform = other->_transform;
    hasTransform = other->_hasTransform;
  }
  @synchronized(self) {
    _output = output;
    CVPixelBufferRelease(_frame);
    _frame = frame;
    _transform = transform;
    _hasTransform = hasTransform;
  }
}

- (CVPixelBufferRef)copyFrameWithTransform:(CGAffineTransform *)transform CF_RETURNS_RETAINED {
  @synchronized(self) {
    if (!_hasTransform) return NULL;
    *transform = _transform;
    AVPlayerItemVideoOutput *output = _output;
    if (output) {
      CMTime time = [output itemTimeForHostTime:CACurrentMediaTime()];
      if ([output hasNewPixelBufferForItemTime:time]) {
        CVPixelBufferRef frame = [output copyPixelBufferForItemTime:time itemTimeForDisplay:NULL];
        if (frame) {
          CVPixelBufferRelease(_frame);
          _frame = frame;
        }
      }
    }
    return _frame ? CVPixelBufferRetain(_frame) : NULL;
  }
}

- (CGSize)frameSize {
  CGAffineTransform transform;
  CVPixelBufferRef frame = [self copyFrameWithTransform:&transform];
  if (!frame) return CGSizeZero;
  CGSize size = CGSizeMake(CVPixelBufferGetWidth(frame), CVPixelBufferGetHeight(frame));
  CVPixelBufferRelease(frame);
  return LynxVideoDisplaySize(size, transform);
}

- (LynxDecodedImage *)snapshot {
  CGAffineTransform transform;
  CVPixelBufferRef frame = [self copyFrameWithTransform:&transform];
  if (!frame) return nil;
  CGImageRef image = NULL;
  OSStatus status = VTCreateCGImageFromCVPixelBuffer(frame, NULL, &image);
  CVPixelBufferRelease(frame);
  if (status != noErr || !image) return nil;
  CGSize stored = CGSizeMake(CGImageGetWidth(image), CGImageGetHeight(image));
  CGRect shown = LynxVideoDisplayRect(stored, transform);
  CGSize shownSize = LynxVideoDisplaySize(stored, transform);
  size_t width = (size_t)shownSize.width;
  size_t height = (size_t)shownSize.height;
  if (width == 0 || height == 0) {
    CGImageRelease(image);
    return nil;
  }
  NSMutableData *pixels = [NSMutableData dataWithLength:width * height * 4];
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef context = CGBitmapContextCreate(
      pixels.mutableBytes, width, height, 8, width * 4, space,
      kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
  CGColorSpaceRelease(space);
  if (!context) {
    CGImageRelease(image);
    return nil;
  }
  CGContextSetBlendMode(context, kCGBlendModeCopy);
  CGContextTranslateCTM(context, 0, height);
  CGContextScaleCTM(context, 1, -1);
  CGContextConcatCTM(context, CGAffineTransformConcat(
                                  transform, CGAffineTransformMakeTranslation(
                                                 -shown.origin.x, -shown.origin.y)));
  CGContextTranslateCTM(context, 0, stored.height);
  CGContextScaleCTM(context, 1, -1);
  CGContextDrawImage(context, CGRectMake(0, 0, stored.width, stored.height), image);
  CGContextRelease(context);
  CGImageRelease(image);
  return [[LynxDecodedImage alloc] initWithPixels:pixels
                                            width:(NSInteger)width
                                           height:(NSInteger)height
                                    premultiplied:YES];
}

@end

#pragma mark - Element

/// Resolves `assets://...` (and `asset:///...`) URLs against
/// `NSBundle.mainBundle.resourceURL`, checking both the exact relative path
/// and the iOS `Bundles/...` case-mapped folder reference.
static NSString *_Nullable LynxResolveVideoSource(NSString *_Nullable raw) {
  if (![raw isKindOfClass:NSString.class] || raw.length == 0) {
    return raw;
  }
  NSString *lower = raw.lowercaseString;
  NSString *relative = nil;
  if ([lower hasPrefix:@"assets://"]) {
    relative = [raw substringFromIndex:[@"assets://" length]];
  } else if ([lower hasPrefix:@"asset:///"]) {
    relative = [raw substringFromIndex:[@"asset:///" length]];
  } else {
    return raw;
  }
  NSRange queryRange = [relative rangeOfString:@"?"];
  if (queryRange.location != NSNotFound) {
    relative = [relative substringToIndex:queryRange.location];
  }
  NSRange hashRange = [relative rangeOfString:@"#"];
  if (hashRange.location != NSNotFound) {
    relative = [relative substringToIndex:hashRange.location];
  }
  relative = [relative stringByReplacingOccurrencesOfString:@"\\" withString:@"/"];
  while ([relative hasPrefix:@"./"]) {
    relative = [relative substringFromIndex:2];
  }
  relative = [relative stringByTrimmingCharactersInSet:
                           [NSCharacterSet characterSetWithCharactersInString:@"/"]];
  if (relative.length == 0) {
    return raw;
  }
  if ([[relative componentsSeparatedByString:@"/"] containsObject:@".."]) {
    return @"";
  }

  NSMutableArray<NSString *> *candidates = [NSMutableArray array];
  [candidates addObject:relative];
  if ([relative.lowercaseString hasPrefix:@"bundles/"]) {
    NSString *suffix = [relative substringFromIndex:[@"bundles/" length]];
    NSString *mapped = [@"Bundles/" stringByAppendingString:suffix];
    if (![mapped isEqualToString:relative]) {
      [candidates addObject:mapped];
    }
  } else if (![relative containsString:@"/"]) {
    [candidates addObject:[@"Bundles/" stringByAppendingString:relative]];
  }

  NSBundle *mainBundle = [NSBundle mainBundle];
  NSURL *resourceRoot = mainBundle.resourceURL;
  NSURL *bundleRoot = mainBundle.bundleURL;
  NSFileManager *fileManager = [NSFileManager defaultManager];
  for (NSString *candidate in candidates) {
    if (resourceRoot) {
      NSURL *candidateURL = [resourceRoot URLByAppendingPathComponent:candidate];
      if ([fileManager fileExistsAtPath:candidateURL.path]) {
        return candidateURL.absoluteString;
      }
    }
    if (bundleRoot) {
      NSURL *candidateURL = [bundleRoot URLByAppendingPathComponent:candidate];
      if ([fileManager fileExistsAtPath:candidateURL.path]) {
        return candidateURL.absoluteString;
      }
    }
  }
  if (resourceRoot && candidates.count > 0) {
    return [resourceRoot URLByAppendingPathComponent:candidates.lastObject].absoluteString;
  }
  return raw;
}

@implementation LynxVideo {
  __weak LynxContext *_lynxContext;
  NSString *_videoId;
  LynxVideoFrames *_frames;
  CALayer *_observedLayer;
  AVPlayerItem *_item;
  AVPlayerItemVideoOutput *_output;
}

- (UIView<LynxVideoPlayable> *)createVideoView {
  return [[LynxShellVideoView alloc] init];
}

- (void)onEngineThread:(dispatch_block_t)block {
  [_lynxContext runOnTasmThread:block];
}

LYNX_PROP_SETTER("src", setSrc, NSString *) {
  NSString *resolved = requestReset ? nil : LynxResolveVideoSource(value);
  [super setSrc:resolved requestReset:requestReset];
}

LYNX_PROP_SETTER("video-id", setVideoId, NSString *) {
  _lynxContext = self.context.lynxContext;
  NSString *videoId = requestReset || ![value isKindOfClass:NSString.class] ? nil : value;
  if (videoId == _videoId || [videoId isEqualToString:_videoId]) return;
  NSString *old = _videoId;
  LynxVideoFrames *oldFrames = _frames;
  _videoId = [videoId copy];
  _frames = videoId ? [[LynxVideoFrames alloc] initWithVideoId:videoId] : nil;
  LynxVideoFrames *frames = _frames;
  if (oldFrames) {
    [frames takeOutputAndFrameFrom:oldFrames];
  } else {
    [frames setOutput:_output];
  }
  [self onEngineThread:^{
    if (old && [LynxCanvasRegistry contextForCanvasId:old] == oldFrames) {
      [LynxCanvasRegistry setContext:nil forCanvasId:old];
    }
    if (frames) [LynxCanvasRegistry setContext:frames forCanvasId:frames.canvasId];
  }];
  [self observePlayer:videoId != nil];
  [self attachOutputTo:[self currentItem]];
}

static const NSInteger kLynxFirstFrameTries = 30;
static const int64_t kLynxFrameNanoseconds = 16666667;

- (void)playableDidLoadFirstFrame:(id<LynxVideoPlayable>)playable
                         duration:(NSTimeInterval)duration {
  [self sendFirstFrame:playable item:_item duration:duration triesLeft:kLynxFirstFrameTries];
}

- (void)sendFirstFrame:(id<LynxVideoPlayable>)playable
                  item:(AVPlayerItem *)item
              duration:(NSTimeInterval)duration
             triesLeft:(NSInteger)triesLeft {
  if (item != _item) return;
  if (!_frames || [_frames frameSize].width > 0 ||
      (triesLeft <= 0 && ![_frames waitsForTransform])) {
    [super playableDidLoadFirstFrame:playable duration:duration];
    return;
  }
  __weak typeof(self) weakSelf = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kLynxFrameNanoseconds),
                 dispatch_get_main_queue(), ^{
                   [weakSelf sendFirstFrame:playable
                                       item:item
                                   duration:duration
                                  triesLeft:triesLeft - 1];
                 });
}

- (void)observePlayer:(BOOL)observe {
  CALayer *layer = self.videoView.layer;
  if (observe && !_observedLayer && [layer isKindOfClass:AVPlayerLayer.class]) {
    [layer addObserver:self
            forKeyPath:@"player.currentItem"
               options:NSKeyValueObservingOptionNew
               context:kLynxVideoItemContext];
    _observedLayer = layer;
  } else if (!observe && _observedLayer) {
    [_observedLayer removeObserver:self
                        forKeyPath:@"player.currentItem"
                           context:kLynxVideoItemContext];
    _observedLayer = nil;
  }
}

- (AVPlayerItem *)currentItem {
  CALayer *layer = self.videoView.layer;
  if (![layer isKindOfClass:AVPlayerLayer.class]) return nil;
  return ((AVPlayerLayer *)layer).player.currentItem;
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary *)change
                       context:(void *)context {
  if (context != kLynxVideoItemContext) {
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
    return;
  }
  dispatch_block_t attach = ^{
    [self attachOutputTo:[self currentItem]];
  };
  if (NSThread.isMainThread) {
    attach();
  } else {
    dispatch_async(dispatch_get_main_queue(), attach);
  }
}

- (void)attachOutputTo:(AVPlayerItem *)item {
  if (!_videoId) item = nil;
  if (item == _item) return;
  if (_item && _output) [_item removeOutput:_output];
  _item = item;
  _output = item ? [[AVPlayerItemVideoOutput alloc] initWithPixelBufferAttributes:nil] : nil;
  if (_output) [item addOutput:_output];
  [_frames setOutput:_output];
  if (_output) [self loadTransformOf:item forOutput:_output];
}

- (void)resolveTransformForTracks:(NSArray<AVAssetTrack *> *)tracks
                       completion:(void (^)(CGAffineTransform))loaded {
  if (tracks.count == 0) {
    loaded(CGAffineTransformIdentity);
    return;
  }
  NSArray<NSString *> *keys = @[ @"enabled", @"preferredTransform" ];
  dispatch_group_t group = dispatch_group_create();
  for (AVAssetTrack *track in tracks) {
    dispatch_group_enter(group);
    [track loadValuesAsynchronouslyForKeys:keys
                         completionHandler:^{
                           dispatch_group_leave(group);
                         }];
  }
  dispatch_group_notify(group, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    AVAssetTrack *shown = tracks.firstObject;
    for (AVAssetTrack *track in tracks) {
      if ([track statusOfValueForKey:@"enabled" error:NULL] == AVKeyValueStatusLoaded &&
          track.enabled) {
        shown = track;
        break;
      }
    }
    loaded([shown statusOfValueForKey:@"preferredTransform" error:NULL] == AVKeyValueStatusLoaded
               ? shown.preferredTransform
               : CGAffineTransformIdentity);
  });
}

- (void)loadTransformOf:(AVPlayerItem *)item forOutput:(AVPlayerItemVideoOutput *)output {
  __weak typeof(self) weakSelf = self;
  void (^loaded)(CGAffineTransform) = ^(CGAffineTransform transform) {
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) strongSelf = weakSelf;
      if (strongSelf) [strongSelf->_frames setTransform:transform forOutput:output];
    });
  };
  AVAsset *asset = item.asset;
  if (@available(iOS 15.0, *)) {
    [asset loadTracksWithMediaType:AVMediaTypeVideo
                 completionHandler:^(NSArray<AVAssetTrack *> *tracks, NSError *error) {
                   typeof(self) strongSelf = weakSelf;
                   if (!strongSelf) {
                     loaded(CGAffineTransformIdentity);
                     return;
                   }
                   [strongSelf resolveTransformForTracks:tracks completion:loaded];
                 }];
  } else {
    [asset loadValuesAsynchronouslyForKeys:@[ @"tracks" ]
                         completionHandler:^{
                           typeof(self) strongSelf = weakSelf;
                           if (!strongSelf ||
                               [asset statusOfValueForKey:@"tracks" error:NULL] !=
                                   AVKeyValueStatusLoaded) {
                             loaded(CGAffineTransformIdentity);
                             return;
                           }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
                           NSArray<AVAssetTrack *> *tracks =
                               [asset tracksWithMediaType:AVMediaTypeVideo];
#pragma clang diagnostic pop
                           [strongSelf resolveTransformForTracks:tracks completion:loaded];
                         }];
  }
}

- (void)dealloc {
  [self observePlayer:NO];
  if (_item && _output) [_item removeOutput:_output];
  NSString *videoId = _videoId;
  LynxVideoFrames *frames = _frames;
  if (videoId) {
    [self onEngineThread:^{
      if ([LynxCanvasRegistry contextForCanvasId:videoId] == frames) {
        [LynxCanvasRegistry setContext:nil forCanvasId:videoId];
      }
    }];
  }
}

@end
