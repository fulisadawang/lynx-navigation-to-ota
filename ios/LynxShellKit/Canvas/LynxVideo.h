// `<video>` enhanced for Canvas 2D / WebGL2 frame reads and offline `assets://`
// bundle video playback.
//
// XElement's AVPlayer renders into an AVPlayerLayer whose pixels cannot be read
// directly. LynxVideo attaches an AVPlayerItemVideoOutput to each AVPlayerItem
// and registers LynxVideoFrames in LynxCanvasRegistry under `video-id`, so 2D
// `drawImage()` and WebGL `texImage2D()` read video frames directly in native.

#import <Foundation/Foundation.h>
#import <XElement/LynxUIVideo.h>

#import "LynxCanvas.h"

NS_ASSUME_NONNULL_BEGIN

/// Video frame source registered in `LynxCanvasRegistry` under `video-id`.
@interface LynxVideoFrames : NSObject <LynxCanvasContext>
/// Returns the display size of the latest decoded frame in pixels, or CGSizeZero before first frame.
- (CGSize)frameSize;
@end

/// Enhanced `video` element supporting `video-id` canvas capture and `assets://` bundle URLs.
@interface LynxVideo : LynxUIVideo
@end

NS_ASSUME_NONNULL_END
