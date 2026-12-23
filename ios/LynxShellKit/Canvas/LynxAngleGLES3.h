// Runtime dynamic symbol table for ANGLE libGLESv2.framework on iOS.
//
// Host apps that also link Apple's OpenGLES.framework (e.g. AMap3DMap via
// LynxMapKit) place `-framework OpenGLES` ahead of `-framework libGLESv2`
// in CocoaPods OTHER_LDFLAGS. Because LynxShellKit is a static framework,
// Mach-O two-level namespace would otherwise bind all gl* calls in
// LynxWebGLContext.o to Apple's OpenGLES.framework (which has no current
// EAGLContext) while egl* binds to ANGLE, causing glLinkProgram and all GL
// calls to fail silently. Resolving gl* directly from ANGLE's libGLESv2
// binary via dlopen/dlsym guarantees 100% isolation regardless of link order
// while leaving AMap3DMap's Apple OpenGLES usage untouched.
#pragma once

#import <dlfcn.h>

#define LYNX_ANGLE_GL_LIST(X) \
  X(glActiveTexture) \
  X(glAttachShader) \
  X(glBeginQuery) \
  X(glBeginTransformFeedback) \
  X(glBindAttribLocation) \
  X(glBindBuffer) \
  X(glBindBufferBase) \
  X(glBindBufferRange) \
  X(glBindFramebuffer) \
  X(glBindRenderbuffer) \
  X(glBindSampler) \
  X(glBindTexture) \
  X(glBindTransformFeedback) \
  X(glBindVertexArray) \
  X(glBlendColor) \
  X(glBlendEquation) \
  X(glBlendEquationSeparate) \
  X(glBlendFunc) \
  X(glBlendFuncSeparate) \
  X(glBlitFramebuffer) \
  X(glBufferData) \
  X(glBufferSubData) \
  X(glCheckFramebufferStatus) \
  X(glClear) \
  X(glClearBufferfi) \
  X(glClearBufferfv) \
  X(glClearBufferiv) \
  X(glClearBufferuiv) \
  X(glClearColor) \
  X(glClearDepthf) \
  X(glClearStencil) \
  X(glClientWaitSync) \
  X(glColorMask) \
  X(glCompileShader) \
  X(glCompressedTexImage2D) \
  X(glCompressedTexImage3D) \
  X(glCompressedTexSubImage2D) \
  X(glCompressedTexSubImage3D) \
  X(glCopyBufferSubData) \
  X(glCopyTexImage2D) \
  X(glCopyTexSubImage2D) \
  X(glCopyTexSubImage3D) \
  X(glCreateProgram) \
  X(glCreateShader) \
  X(glCullFace) \
  X(glDeleteBuffers) \
  X(glDeleteFramebuffers) \
  X(glDeleteProgram) \
  X(glDeleteQueries) \
  X(glDeleteRenderbuffers) \
  X(glDeleteSamplers) \
  X(glDeleteShader) \
  X(glDeleteSync) \
  X(glDeleteTextures) \
  X(glDeleteTransformFeedbacks) \
  X(glDeleteVertexArrays) \
  X(glDepthFunc) \
  X(glDepthMask) \
  X(glDepthRangef) \
  X(glDetachShader) \
  X(glDisable) \
  X(glDisableVertexAttribArray) \
  X(glDrawArrays) \
  X(glDrawArraysInstanced) \
  X(glDrawBuffers) \
  X(glDrawElements) \
  X(glDrawElementsInstanced) \
  X(glDrawRangeElements) \
  X(glEnable) \
  X(glEnableVertexAttribArray) \
  X(glEndQuery) \
  X(glEndTransformFeedback) \
  X(glFenceSync) \
  X(glFinish) \
  X(glFlush) \
  X(glFramebufferRenderbuffer) \
  X(glFramebufferTexture2D) \
  X(glFramebufferTextureLayer) \
  X(glFrontFace) \
  X(glGenBuffers) \
  X(glGenFramebuffers) \
  X(glGenQueries) \
  X(glGenRenderbuffers) \
  X(glGenSamplers) \
  X(glGenTextures) \
  X(glGenTransformFeedbacks) \
  X(glGenVertexArrays) \
  X(glGenerateMipmap) \
  X(glGetActiveAttrib) \
  X(glGetActiveUniform) \
  X(glGetActiveUniformBlockName) \
  X(glGetActiveUniformBlockiv) \
  X(glGetActiveUniformsiv) \
  X(glGetAttribLocation) \
  X(glGetBooleanv) \
  X(glGetBufferParameteri64v) \
  X(glGetBufferParameteriv) \
  X(glGetError) \
  X(glGetFloatv) \
  X(glGetFragDataLocation) \
  X(glGetFramebufferAttachmentParameteriv) \
  X(glGetInteger64i_v) \
  X(glGetInteger64v) \
  X(glGetIntegeri_v) \
  X(glGetIntegerv) \
  X(glGetInternalformativ) \
  X(glGetProgramInfoLog) \
  X(glGetProgramiv) \
  X(glGetQueryObjectuiv) \
  X(glGetRenderbufferParameteriv) \
  X(glGetSamplerParameterfv) \
  X(glGetSamplerParameteriv) \
  X(glGetShaderInfoLog) \
  X(glGetShaderPrecisionFormat) \
  X(glGetShaderiv) \
  X(glGetString) \
  X(glGetStringi) \
  X(glGetSynciv) \
  X(glGetTexParameterfv) \
  X(glGetTexParameteriv) \
  X(glGetTransformFeedbackVarying) \
  X(glGetUniformBlockIndex) \
  X(glGetUniformIndices) \
  X(glGetUniformLocation) \
  X(glGetUniformfv) \
  X(glGetUniformiv) \
  X(glGetUniformuiv) \
  X(glGetVertexAttribPointerv) \
  X(glGetVertexAttribfv) \
  X(glGetVertexAttribiv) \
  X(glHint) \
  X(glInvalidateFramebuffer) \
  X(glInvalidateSubFramebuffer) \
  X(glIsEnabled) \
  X(glLineWidth) \
  X(glLinkProgram) \
  X(glMapBufferRange) \
  X(glPauseTransformFeedback) \
  X(glPixelStorei) \
  X(glPolygonOffset) \
  X(glReadBuffer) \
  X(glReadPixels) \
  X(glRenderbufferStorage) \
  X(glRenderbufferStorageMultisample) \
  X(glResumeTransformFeedback) \
  X(glSampleCoverage) \
  X(glSamplerParameterf) \
  X(glSamplerParameteri) \
  X(glScissor) \
  X(glShaderSource) \
  X(glStencilFunc) \
  X(glStencilFuncSeparate) \
  X(glStencilMask) \
  X(glStencilMaskSeparate) \
  X(glStencilOp) \
  X(glStencilOpSeparate) \
  X(glTexImage2D) \
  X(glTexImage3D) \
  X(glTexParameterf) \
  X(glTexParameteri) \
  X(glTexStorage2D) \
  X(glTexStorage3D) \
  X(glTexSubImage2D) \
  X(glTexSubImage3D) \
  X(glTransformFeedbackVaryings) \
  X(glUniform1f) \
  X(glUniform1fv) \
  X(glUniform1i) \
  X(glUniform1iv) \
  X(glUniform1ui) \
  X(glUniform1uiv) \
  X(glUniform2f) \
  X(glUniform2fv) \
  X(glUniform2i) \
  X(glUniform2iv) \
  X(glUniform2ui) \
  X(glUniform2uiv) \
  X(glUniform3f) \
  X(glUniform3fv) \
  X(glUniform3i) \
  X(glUniform3iv) \
  X(glUniform3ui) \
  X(glUniform3uiv) \
  X(glUniform4f) \
  X(glUniform4fv) \
  X(glUniform4i) \
  X(glUniform4iv) \
  X(glUniform4ui) \
  X(glUniform4uiv) \
  X(glUniformBlockBinding) \
  X(glUniformMatrix2fv) \
  X(glUniformMatrix2x3fv) \
  X(glUniformMatrix2x4fv) \
  X(glUniformMatrix3fv) \
  X(glUniformMatrix3x2fv) \
  X(glUniformMatrix3x4fv) \
  X(glUniformMatrix4fv) \
  X(glUniformMatrix4x2fv) \
  X(glUniformMatrix4x3fv) \
  X(glUnmapBuffer) \
  X(glUseProgram) \
  X(glValidateProgram) \
  X(glVertexAttrib4f) \
  X(glVertexAttribDivisor) \
  X(glVertexAttribI4i) \
  X(glVertexAttribI4ui) \
  X(glVertexAttribIPointer) \
  X(glVertexAttribPointer) \
  X(glViewport) \
  X(glWaitSync)

typedef struct {
#define LYNX_ANGLE_GL_FIELD(name) __typeof__(&name) name;
  LYNX_ANGLE_GL_LIST(LYNX_ANGLE_GL_FIELD)
#undef LYNX_ANGLE_GL_FIELD
} LynxAngleGLTable;

static LynxAngleGLTable _lynxAngleGL;

static void LynxLoadAngleGL(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    void *handle = NULL;
    Dl_info info;
    if (dladdr((const void *)&eglGetPlatformDisplay, &info) && info.dli_fname) {
      NSString *eglPath = [NSString stringWithUTF8String:info.dli_fname];
      NSString *frameworksDir =
          [[eglPath stringByDeletingLastPathComponent] stringByDeletingLastPathComponent];
      NSString *glesPath =
          [frameworksDir stringByAppendingPathComponent:@"libGLESv2.framework/libGLESv2"];
      handle = dlopen(glesPath.UTF8String, RTLD_LAZY | RTLD_LOCAL);
    }
    if (!handle) {
      handle = dlopen("@rpath/libGLESv2.framework/libGLESv2", RTLD_LAZY | RTLD_LOCAL);
    }
    NSCAssert(handle != NULL, @"Failed to load ANGLE libGLESv2.framework: %s", dlerror());
#define LYNX_ANGLE_GL_LOAD(name) \
    _lynxAngleGL.name = (__typeof__(&name))dlsym(handle, #name); \
    NSCAssert(_lynxAngleGL.name != NULL, @"Missing ANGLE libGLESv2 symbol %s", #name);
    LYNX_ANGLE_GL_LIST(LYNX_ANGLE_GL_LOAD)
#undef LYNX_ANGLE_GL_LOAD
  });
}

#define glActiveTexture _lynxAngleGL.glActiveTexture
#define glAttachShader _lynxAngleGL.glAttachShader
#define glBeginQuery _lynxAngleGL.glBeginQuery
#define glBeginTransformFeedback _lynxAngleGL.glBeginTransformFeedback
#define glBindAttribLocation _lynxAngleGL.glBindAttribLocation
#define glBindBuffer _lynxAngleGL.glBindBuffer
#define glBindBufferBase _lynxAngleGL.glBindBufferBase
#define glBindBufferRange _lynxAngleGL.glBindBufferRange
#define glBindFramebuffer _lynxAngleGL.glBindFramebuffer
#define glBindRenderbuffer _lynxAngleGL.glBindRenderbuffer
#define glBindSampler _lynxAngleGL.glBindSampler
#define glBindTexture _lynxAngleGL.glBindTexture
#define glBindTransformFeedback _lynxAngleGL.glBindTransformFeedback
#define glBindVertexArray _lynxAngleGL.glBindVertexArray
#define glBlendColor _lynxAngleGL.glBlendColor
#define glBlendEquation _lynxAngleGL.glBlendEquation
#define glBlendEquationSeparate _lynxAngleGL.glBlendEquationSeparate
#define glBlendFunc _lynxAngleGL.glBlendFunc
#define glBlendFuncSeparate _lynxAngleGL.glBlendFuncSeparate
#define glBlitFramebuffer _lynxAngleGL.glBlitFramebuffer
#define glBufferData _lynxAngleGL.glBufferData
#define glBufferSubData _lynxAngleGL.glBufferSubData
#define glCheckFramebufferStatus _lynxAngleGL.glCheckFramebufferStatus
#define glClear _lynxAngleGL.glClear
#define glClearBufferfi _lynxAngleGL.glClearBufferfi
#define glClearBufferfv _lynxAngleGL.glClearBufferfv
#define glClearBufferiv _lynxAngleGL.glClearBufferiv
#define glClearBufferuiv _lynxAngleGL.glClearBufferuiv
#define glClearColor _lynxAngleGL.glClearColor
#define glClearDepthf _lynxAngleGL.glClearDepthf
#define glClearStencil _lynxAngleGL.glClearStencil
#define glClientWaitSync _lynxAngleGL.glClientWaitSync
#define glColorMask _lynxAngleGL.glColorMask
#define glCompileShader _lynxAngleGL.glCompileShader
#define glCompressedTexImage2D _lynxAngleGL.glCompressedTexImage2D
#define glCompressedTexImage3D _lynxAngleGL.glCompressedTexImage3D
#define glCompressedTexSubImage2D _lynxAngleGL.glCompressedTexSubImage2D
#define glCompressedTexSubImage3D _lynxAngleGL.glCompressedTexSubImage3D
#define glCopyBufferSubData _lynxAngleGL.glCopyBufferSubData
#define glCopyTexImage2D _lynxAngleGL.glCopyTexImage2D
#define glCopyTexSubImage2D _lynxAngleGL.glCopyTexSubImage2D
#define glCopyTexSubImage3D _lynxAngleGL.glCopyTexSubImage3D
#define glCreateProgram _lynxAngleGL.glCreateProgram
#define glCreateShader _lynxAngleGL.glCreateShader
#define glCullFace _lynxAngleGL.glCullFace
#define glDeleteBuffers _lynxAngleGL.glDeleteBuffers
#define glDeleteFramebuffers _lynxAngleGL.glDeleteFramebuffers
#define glDeleteProgram _lynxAngleGL.glDeleteProgram
#define glDeleteQueries _lynxAngleGL.glDeleteQueries
#define glDeleteRenderbuffers _lynxAngleGL.glDeleteRenderbuffers
#define glDeleteSamplers _lynxAngleGL.glDeleteSamplers
#define glDeleteShader _lynxAngleGL.glDeleteShader
#define glDeleteSync _lynxAngleGL.glDeleteSync
#define glDeleteTextures _lynxAngleGL.glDeleteTextures
#define glDeleteTransformFeedbacks _lynxAngleGL.glDeleteTransformFeedbacks
#define glDeleteVertexArrays _lynxAngleGL.glDeleteVertexArrays
#define glDepthFunc _lynxAngleGL.glDepthFunc
#define glDepthMask _lynxAngleGL.glDepthMask
#define glDepthRangef _lynxAngleGL.glDepthRangef
#define glDetachShader _lynxAngleGL.glDetachShader
#define glDisable _lynxAngleGL.glDisable
#define glDisableVertexAttribArray _lynxAngleGL.glDisableVertexAttribArray
#define glDrawArrays _lynxAngleGL.glDrawArrays
#define glDrawArraysInstanced _lynxAngleGL.glDrawArraysInstanced
#define glDrawBuffers _lynxAngleGL.glDrawBuffers
#define glDrawElements _lynxAngleGL.glDrawElements
#define glDrawElementsInstanced _lynxAngleGL.glDrawElementsInstanced
#define glDrawRangeElements _lynxAngleGL.glDrawRangeElements
#define glEnable _lynxAngleGL.glEnable
#define glEnableVertexAttribArray _lynxAngleGL.glEnableVertexAttribArray
#define glEndQuery _lynxAngleGL.glEndQuery
#define glEndTransformFeedback _lynxAngleGL.glEndTransformFeedback
#define glFenceSync _lynxAngleGL.glFenceSync
#define glFinish _lynxAngleGL.glFinish
#define glFlush _lynxAngleGL.glFlush
#define glFramebufferRenderbuffer _lynxAngleGL.glFramebufferRenderbuffer
#define glFramebufferTexture2D _lynxAngleGL.glFramebufferTexture2D
#define glFramebufferTextureLayer _lynxAngleGL.glFramebufferTextureLayer
#define glFrontFace _lynxAngleGL.glFrontFace
#define glGenBuffers _lynxAngleGL.glGenBuffers
#define glGenFramebuffers _lynxAngleGL.glGenFramebuffers
#define glGenQueries _lynxAngleGL.glGenQueries
#define glGenRenderbuffers _lynxAngleGL.glGenRenderbuffers
#define glGenSamplers _lynxAngleGL.glGenSamplers
#define glGenTextures _lynxAngleGL.glGenTextures
#define glGenTransformFeedbacks _lynxAngleGL.glGenTransformFeedbacks
#define glGenVertexArrays _lynxAngleGL.glGenVertexArrays
#define glGenerateMipmap _lynxAngleGL.glGenerateMipmap
#define glGetActiveAttrib _lynxAngleGL.glGetActiveAttrib
#define glGetActiveUniform _lynxAngleGL.glGetActiveUniform
#define glGetActiveUniformBlockName _lynxAngleGL.glGetActiveUniformBlockName
#define glGetActiveUniformBlockiv _lynxAngleGL.glGetActiveUniformBlockiv
#define glGetActiveUniformsiv _lynxAngleGL.glGetActiveUniformsiv
#define glGetAttribLocation _lynxAngleGL.glGetAttribLocation
#define glGetBooleanv _lynxAngleGL.glGetBooleanv
#define glGetBufferParameteri64v _lynxAngleGL.glGetBufferParameteri64v
#define glGetBufferParameteriv _lynxAngleGL.glGetBufferParameteriv
#define glGetError _lynxAngleGL.glGetError
#define glGetFloatv _lynxAngleGL.glGetFloatv
#define glGetFragDataLocation _lynxAngleGL.glGetFragDataLocation
#define glGetFramebufferAttachmentParameteriv _lynxAngleGL.glGetFramebufferAttachmentParameteriv
#define glGetInteger64i_v _lynxAngleGL.glGetInteger64i_v
#define glGetInteger64v _lynxAngleGL.glGetInteger64v
#define glGetIntegeri_v _lynxAngleGL.glGetIntegeri_v
#define glGetIntegerv _lynxAngleGL.glGetIntegerv
#define glGetInternalformativ _lynxAngleGL.glGetInternalformativ
#define glGetProgramInfoLog _lynxAngleGL.glGetProgramInfoLog
#define glGetProgramiv _lynxAngleGL.glGetProgramiv
#define glGetQueryObjectuiv _lynxAngleGL.glGetQueryObjectuiv
#define glGetRenderbufferParameteriv _lynxAngleGL.glGetRenderbufferParameteriv
#define glGetSamplerParameterfv _lynxAngleGL.glGetSamplerParameterfv
#define glGetSamplerParameteriv _lynxAngleGL.glGetSamplerParameteriv
#define glGetShaderInfoLog _lynxAngleGL.glGetShaderInfoLog
#define glGetShaderPrecisionFormat _lynxAngleGL.glGetShaderPrecisionFormat
#define glGetShaderiv _lynxAngleGL.glGetShaderiv
#define glGetString _lynxAngleGL.glGetString
#define glGetStringi _lynxAngleGL.glGetStringi
#define glGetSynciv _lynxAngleGL.glGetSynciv
#define glGetTexParameterfv _lynxAngleGL.glGetTexParameterfv
#define glGetTexParameteriv _lynxAngleGL.glGetTexParameteriv
#define glGetTransformFeedbackVarying _lynxAngleGL.glGetTransformFeedbackVarying
#define glGetUniformBlockIndex _lynxAngleGL.glGetUniformBlockIndex
#define glGetUniformIndices _lynxAngleGL.glGetUniformIndices
#define glGetUniformLocation _lynxAngleGL.glGetUniformLocation
#define glGetUniformfv _lynxAngleGL.glGetUniformfv
#define glGetUniformiv _lynxAngleGL.glGetUniformiv
#define glGetUniformuiv _lynxAngleGL.glGetUniformuiv
#define glGetVertexAttribPointerv _lynxAngleGL.glGetVertexAttribPointerv
#define glGetVertexAttribfv _lynxAngleGL.glGetVertexAttribfv
#define glGetVertexAttribiv _lynxAngleGL.glGetVertexAttribiv
#define glHint _lynxAngleGL.glHint
#define glInvalidateFramebuffer _lynxAngleGL.glInvalidateFramebuffer
#define glInvalidateSubFramebuffer _lynxAngleGL.glInvalidateSubFramebuffer
#define glIsEnabled _lynxAngleGL.glIsEnabled
#define glLineWidth _lynxAngleGL.glLineWidth
#define glLinkProgram _lynxAngleGL.glLinkProgram
#define glMapBufferRange _lynxAngleGL.glMapBufferRange
#define glPauseTransformFeedback _lynxAngleGL.glPauseTransformFeedback
#define glPixelStorei _lynxAngleGL.glPixelStorei
#define glPolygonOffset _lynxAngleGL.glPolygonOffset
#define glReadBuffer _lynxAngleGL.glReadBuffer
#define glReadPixels _lynxAngleGL.glReadPixels
#define glRenderbufferStorage _lynxAngleGL.glRenderbufferStorage
#define glRenderbufferStorageMultisample _lynxAngleGL.glRenderbufferStorageMultisample
#define glResumeTransformFeedback _lynxAngleGL.glResumeTransformFeedback
#define glSampleCoverage _lynxAngleGL.glSampleCoverage
#define glSamplerParameterf _lynxAngleGL.glSamplerParameterf
#define glSamplerParameteri _lynxAngleGL.glSamplerParameteri
#define glScissor _lynxAngleGL.glScissor
#define glShaderSource _lynxAngleGL.glShaderSource
#define glStencilFunc _lynxAngleGL.glStencilFunc
#define glStencilFuncSeparate _lynxAngleGL.glStencilFuncSeparate
#define glStencilMask _lynxAngleGL.glStencilMask
#define glStencilMaskSeparate _lynxAngleGL.glStencilMaskSeparate
#define glStencilOp _lynxAngleGL.glStencilOp
#define glStencilOpSeparate _lynxAngleGL.glStencilOpSeparate
#define glTexImage2D _lynxAngleGL.glTexImage2D
#define glTexImage3D _lynxAngleGL.glTexImage3D
#define glTexParameterf _lynxAngleGL.glTexParameterf
#define glTexParameteri _lynxAngleGL.glTexParameteri
#define glTexStorage2D _lynxAngleGL.glTexStorage2D
#define glTexStorage3D _lynxAngleGL.glTexStorage3D
#define glTexSubImage2D _lynxAngleGL.glTexSubImage2D
#define glTexSubImage3D _lynxAngleGL.glTexSubImage3D
#define glTransformFeedbackVaryings _lynxAngleGL.glTransformFeedbackVaryings
#define glUniform1f _lynxAngleGL.glUniform1f
#define glUniform1fv _lynxAngleGL.glUniform1fv
#define glUniform1i _lynxAngleGL.glUniform1i
#define glUniform1iv _lynxAngleGL.glUniform1iv
#define glUniform1ui _lynxAngleGL.glUniform1ui
#define glUniform1uiv _lynxAngleGL.glUniform1uiv
#define glUniform2f _lynxAngleGL.glUniform2f
#define glUniform2fv _lynxAngleGL.glUniform2fv
#define glUniform2i _lynxAngleGL.glUniform2i
#define glUniform2iv _lynxAngleGL.glUniform2iv
#define glUniform2ui _lynxAngleGL.glUniform2ui
#define glUniform2uiv _lynxAngleGL.glUniform2uiv
#define glUniform3f _lynxAngleGL.glUniform3f
#define glUniform3fv _lynxAngleGL.glUniform3fv
#define glUniform3i _lynxAngleGL.glUniform3i
#define glUniform3iv _lynxAngleGL.glUniform3iv
#define glUniform3ui _lynxAngleGL.glUniform3ui
#define glUniform3uiv _lynxAngleGL.glUniform3uiv
#define glUniform4f _lynxAngleGL.glUniform4f
#define glUniform4fv _lynxAngleGL.glUniform4fv
#define glUniform4i _lynxAngleGL.glUniform4i
#define glUniform4iv _lynxAngleGL.glUniform4iv
#define glUniform4ui _lynxAngleGL.glUniform4ui
#define glUniform4uiv _lynxAngleGL.glUniform4uiv
#define glUniformBlockBinding _lynxAngleGL.glUniformBlockBinding
#define glUniformMatrix2fv _lynxAngleGL.glUniformMatrix2fv
#define glUniformMatrix2x3fv _lynxAngleGL.glUniformMatrix2x3fv
#define glUniformMatrix2x4fv _lynxAngleGL.glUniformMatrix2x4fv
#define glUniformMatrix3fv _lynxAngleGL.glUniformMatrix3fv
#define glUniformMatrix3x2fv _lynxAngleGL.glUniformMatrix3x2fv
#define glUniformMatrix3x4fv _lynxAngleGL.glUniformMatrix3x4fv
#define glUniformMatrix4fv _lynxAngleGL.glUniformMatrix4fv
#define glUniformMatrix4x2fv _lynxAngleGL.glUniformMatrix4x2fv
#define glUniformMatrix4x3fv _lynxAngleGL.glUniformMatrix4x3fv
#define glUnmapBuffer _lynxAngleGL.glUnmapBuffer
#define glUseProgram _lynxAngleGL.glUseProgram
#define glValidateProgram _lynxAngleGL.glValidateProgram
#define glVertexAttrib4f _lynxAngleGL.glVertexAttrib4f
#define glVertexAttribDivisor _lynxAngleGL.glVertexAttribDivisor
#define glVertexAttribI4i _lynxAngleGL.glVertexAttribI4i
#define glVertexAttribI4ui _lynxAngleGL.glVertexAttribI4ui
#define glVertexAttribIPointer _lynxAngleGL.glVertexAttribIPointer
#define glVertexAttribPointer _lynxAngleGL.glVertexAttribPointer
#define glViewport _lynxAngleGL.glViewport
#define glWaitSync _lynxAngleGL.glWaitSync
