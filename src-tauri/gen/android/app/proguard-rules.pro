# Keep all TPQ Nurul Karomah Android classes, JNI bridge methods, FCM service & Tauri WebView bridge
-keep class com.tpq.nurulkaromah.** { *; }
-keepclassmembers class com.tpq.nurulkaromah.** { *; }

# Keep Tauri / Wry runtime classes & native methods
-keep class app.tauri.** { *; }
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}

# Preserve line numbers for readable crash diagnostics
-keepattributes SourceFile,LineNumberTable
