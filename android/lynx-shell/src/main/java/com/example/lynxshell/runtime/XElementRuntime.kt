package com.example.lynxshell.runtime

import com.example.lynxshell.canvas.VideoUI
import com.example.lynxshell.xelement.InputUI
import com.example.lynxshell.xelement.TextAreaUI
import com.lynx.tasm.LynxViewBuilder
import com.lynx.xelement.XElementBehaviors

/**
 * Lynx 4.3 XElement 的统一运行时注册入口。
 *
 * Gradle 已显式引入 Input、Overlay、ViewPager、ScrollCoordinator、SVG、Markdown、
 * Refresh、BlurView、WebView 与 Video。这里使用官方 [XElementBehaviors]
 * 聚合器，把各 AAR 由注解处理器生成的 Behavior 一次性注册到每个 [LynxViewBuilder]，
 * 并以壳内增强实现替换 `video`（Video-to-Canvas 与 `assets://` 离线视频）、
 * `input`（autofill / incognito / autocapitalize）和 `textarea`（autocapitalize）。
 *
 * 不要在业务页面里零散注册单个 Behavior，否则不同页面可能出现组件能力不一致。
 */
object XElementRuntime {
    /**
     * 将当前版本携带的全部 XElement Behavior 安装到 Builder。
     *
     * [XElementBehaviors.create] 会读取 `com.lynx.xelement.BehaviorGenerator` 与
     * `com.lynx.xelement.svg.BehaviorGenerator`，因此 R8 keep 规则也在本 Module 的
     * `consumer-rules.pro` 中显式保留这两个生成类。
     * AnimaX 由独立专项分支启用，本分支在聚合结果上显式过滤其 Behavior，
     * 同时过滤掉由壳增强实现接管的 `video`、`input`、`textarea` 后再追加增强 Behavior。
     */
    fun install(builder: LynxViewBuilder) {
        val base = XElementBehaviors().create().filterNot { it.name in FILTERED_BEHAVIOR_NAMES }
        builder.addBehaviors(
            base + listOf(
                VideoUI.behavior(),
                InputUI.behavior(),
                TextAreaUI.behavior(),
            ),
        )
    }

    private const val ANIMAX_BEHAVIOR_NAME = "animax-view"
    private val FILTERED_BEHAVIOR_NAMES = setOf(
        ANIMAX_BEHAVIOR_NAME,
        "video",
        "input",
        "textarea",
    )
}
