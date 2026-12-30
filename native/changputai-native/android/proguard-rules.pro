# Preserve ChangputaiNative Capacitor plugin class and @PluginMethod entry points under R8 release shrinking
-keep class com.changputai.nativeplugin.** { *; }
-keepclassmembers class com.changputai.nativeplugin.** {
    @com.getcapacitor.PluginMethod <methods>;
}
