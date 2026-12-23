# AMap uses reflective/internal registration for parts of the native map stack.
-keep class com.amap.api.** { *; }
-keep class com.autonavi.** { *; }

# Keep Lynx custom UIs and hand-written $$PropsSetter / $$MethodInvoker classes loaded via reflection.
-keep class com.example.lynxmap.LynxMapUI { *; }
-keep class com.example.lynxmap.LynxMapUI$$PropsSetter { *; }
-keep class com.example.lynxmap.LynxMapUI$$MethodInvoker { *; }
-keep class com.example.lynxmap.LynxMapMarkerUI { *; }
-keep class com.example.lynxmap.LynxMapMarkerUI$$PropsSetter { *; }
-keep class com.example.lynxmap.LynxMapMarkerUI$$MethodInvoker { *; }

# Keep ServiceLoader SPI implementation for LynxHost auto-discovery under R8.
-keep class com.aloka.lynx.map.LynxMapPlugin {
    public <init>();
    *;
}
