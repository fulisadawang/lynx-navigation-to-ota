# 手写 Native Module 由 Lynx Runtime 按注册信息创建，业务开启 R8 时必须保留。
-keep class com.example.lynxshell.bridge.** { *; }

# XElementBehaviors 通过反射查找注解处理器生成的 BehaviorGenerator。
-keep class com.lynx.xelement.BehaviorGenerator { *; }
-keep class com.lynx.xelement.svg.BehaviorGenerator { *; }

# Canvas 原生元素和 Canvas/WebGL Module 由 Lynx Behavior/Module 反射创建。
-keep class com.example.lynxshell.canvas.** { *; }
-keep class com.example.lynxshell.canvas.VideoUI$$PropsSetter { *; }
-keep class com.example.lynxshell.canvas.VideoUI$$MethodInvoker { *; }

# XElement 增强组件及 PropsSetter/MethodInvoker 由 Lynx 反射创建。
-keep class com.example.lynxshell.xelement.** { *; }
-keep class com.example.lynxshell.xelement.InputUI$$PropsSetter { *; }
-keep class com.example.lynxshell.xelement.InputUI$$MethodInvoker { *; }
-keep class com.example.lynxshell.xelement.TextAreaUI$$PropsSetter { *; }
-keep class com.example.lynxshell.xelement.TextAreaUI$$MethodInvoker { *; }

# Web Standards 原生 Module（含 HttpStreamModule、WebSocketModule 等）。
-keep class com.example.lynxshell.web.** { *; }

# Aloka Lynx v1.2.0 公开门面与 ServiceLoader SPI 插件扩展接口。
-keep class com.aloka.lynx.** { *; }
-keep interface com.aloka.lynx.LynxPlugin { *; }
-keep class * implements com.aloka.lynx.LynxPlugin {
    public <init>();
    *;
}
