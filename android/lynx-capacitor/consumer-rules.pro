# The public entry is registered by LynxRuntimeInitializer. Keep its methods
# and the statically listed adapter types when a consuming app enables R8.
-keep class com.example.lynxcapacitormodule.** { *; }

# Keep ServiceLoader SPI implementation for LynxHost auto-discovery under R8.
-keep class com.aloka.lynx.capacitor.LynxCapacitorPlugin {
    public <init>();
    *;
}
