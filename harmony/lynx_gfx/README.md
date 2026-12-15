# HarmonyOS Lynx Gfx 4.2.0

沿用项目的本地 HAR 和 override，确保发布包与宿主使用相同的 Gfx。两个动态库直接提取自 [官方 OHPM 4.2.0 HAR](https://ohpm.openharmony.cn/ohpm/@lynx/gfx/-/gfx-4.2.0.har) 的 `package/libs/<ABI>/liblynxgfx.so`，已按 OHPM 的 SHA-512 校验原包。

## 动态库 SHA-256

- arm64-v8a `9da8af942309a684e2296f1f4843e09438a50ebaa7cada259541df62742ca153`
- x86_64 `063a38658daf5aac8367851c63f12f14a435eaa50dcdeda7904dd3ee9255804e`

升级时同步核对同版本的 Lynx、LynxBase 和 native-release.json 中的摘要。
