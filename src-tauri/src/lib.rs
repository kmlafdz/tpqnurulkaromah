use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};

static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static LATEST_FCM_TOKEN: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static PENDING_CHAT_REPLIES: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
static PENDING_OPEN_ROUTE: OnceLock<Mutex<Option<String>>> = OnceLock::new();

#[cfg(target_os = "android")]
static ANDROID_JVM: OnceLock<jni::JavaVM> = OnceLock::new();

#[cfg(target_os = "android")]
static BRIDGE_CLASS: OnceLock<jni::objects::GlobalRef> = OnceLock::new();

#[cfg(target_os = "android")]
fn clear_jni_exception(env: &mut jni::JNIEnv) {
  if env.exception_check().unwrap_or(false) {
    let _ = env.exception_clear();
  }
}

#[tauri::command]
fn get_fcm_token() -> Option<String> {
  LATEST_FCM_TOKEN
    .get_or_init(|| Mutex::new(None))
    .lock()
    .ok()
    .and_then(|guard| guard.clone())
}

#[tauri::command]
fn take_pending_chat_replies() -> Vec<String> {
  let lock = PENDING_CHAT_REPLIES.get_or_init(|| Mutex::new(Vec::new()));
  if let Ok(mut guard) = lock.lock() {
    let items = guard.clone();
    guard.clear();
    return items;
  }
  Vec::new()
}

#[tauri::command]
fn take_pending_open_route() -> Option<String> {
  let lock = PENDING_OPEN_ROUTE.get_or_init(|| Mutex::new(None));
  if let Ok(mut guard) = lock.lock() {
    return guard.take();
  }
  None
}

#[tauri::command]
fn set_chat_user_context(
  sender_id: String,
  sender_name: String,
  sender_role: String,
  sender_class: String,
  relay_url: String,
  relay_secret: String,
) {
  #[cfg(target_os = "android")]
  {
    if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
      if let Ok(mut env) = jvm.attach_current_thread() {
        if let (Ok(j_id), Ok(j_name), Ok(j_role), Ok(j_class), Ok(j_url), Ok(j_sec)) = (
          env.new_string(&sender_id),
          env.new_string(&sender_name),
          env.new_string(&sender_role),
          env.new_string(&sender_class),
          env.new_string(&relay_url),
          env.new_string(&relay_secret),
        ) {
          let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
          let _ = env.call_static_method(
            cls,
            "setChatUserContext",
            "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V",
            &[
              jni::objects::JValue::Object(&j_id),
              jni::objects::JValue::Object(&j_name),
              jni::objects::JValue::Object(&j_role),
              jni::objects::JValue::Object(&j_class),
              jni::objects::JValue::Object(&j_url),
              jni::objects::JValue::Object(&j_sec),
            ],
          );
          clear_jni_exception(&mut env);
        }
      }
    }
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (sender_id, sender_name, sender_role, sender_class, relay_url, relay_secret);
  }
}

#[tauri::command]
fn show_local_notification(title: String, body: String) {
  #[cfg(target_os = "android")]
  {
    if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
      if let Ok(mut env) = jvm.attach_current_thread() {
        if let (Ok(j_title), Ok(j_body)) = (env.new_string(&title), env.new_string(&body)) {
          let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
          let _ = env.call_static_method(
            cls,
            "showLocalNotification",
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[jni::objects::JValue::Object(&j_title), jni::objects::JValue::Object(&j_body)],
          );
          clear_jni_exception(&mut env);
        }
      }
    }
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (title, body);
  }
}

#[tauri::command]
fn show_chat_notification(sender: String, body: String) {
  #[cfg(target_os = "android")]
  {
    if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
      if let Ok(mut env) = jvm.attach_current_thread() {
        if let (Ok(j_sender), Ok(j_body)) = (env.new_string(&sender), env.new_string(&body)) {
          let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
          let _ = env.call_static_method(
            cls,
            "showChatNotificationFromRust",
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[jni::objects::JValue::Object(&j_sender), jni::objects::JValue::Object(&j_body)],
          );
          clear_jni_exception(&mut env);
        }
      }
    }
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (sender, body);
  }
}

#[tauri::command]
fn clear_chat_notifications() {
  #[cfg(target_os = "android")]
  {
    if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
      if let Ok(mut env) = jvm.attach_current_thread() {
        let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
        let _ = env.call_static_method(
          cls,
          "clearChatNotifications",
          "()V",
          &[],
        );
        clear_jni_exception(&mut env);
      }
    }
  }
}

#[tauri::command]
async fn save_file_to_downloads(file_name: String, mime_type: String, base64_data: String) -> bool {
  #[cfg(target_os = "android")]
  {
    tauri::async_runtime::spawn_blocking(move || {
      if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
        if let Ok(mut env) = jvm.attach_current_thread() {
          if let (Ok(j_name), Ok(j_mime), Ok(j_data)) = (
            env.new_string(&file_name),
            env.new_string(&mime_type),
            env.new_string(&base64_data),
          ) {
            let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
            let res = env.call_static_method(
              cls,
              "saveFileToDownloads",
              "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Z",
              &[
                jni::objects::JValue::Object(&j_name),
                jni::objects::JValue::Object(&j_mime),
                jni::objects::JValue::Object(&j_data),
              ],
            );
            clear_jni_exception(&mut env);
            if let Ok(val) = res {
              return val.z().unwrap_or(false);
            }
          }
        }
      }
      false
    })
    .await
    .unwrap_or(false)
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (file_name, mime_type, base64_data);
    false
  }
}

#[tauri::command]
async fn download_url_to_downloads(url: String, file_name: String, mime_type: String) -> bool {
  #[cfg(target_os = "android")]
  {
    tauri::async_runtime::spawn_blocking(move || {
      if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
        if let Ok(mut env) = jvm.attach_current_thread() {
          if let (Ok(j_url), Ok(j_name), Ok(j_mime)) = (
            env.new_string(&url),
            env.new_string(&file_name),
            env.new_string(&mime_type),
          ) {
            let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
            let res = env.call_static_method(
              cls,
              "downloadUrlToDownloads",
              "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Z",
              &[
                jni::objects::JValue::Object(&j_url),
                jni::objects::JValue::Object(&j_name),
                jni::objects::JValue::Object(&j_mime),
              ],
            );
            clear_jni_exception(&mut env);
            if let Ok(val) = res {
              return val.z().unwrap_or(false);
            }
          }
        }
      }
      false
    })
    .await
    .unwrap_or(false)
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (url, file_name, mime_type);
    false
  }
}

#[tauri::command]
async fn download_and_install_apk(url: String) -> bool {
  #[cfg(target_os = "android")]
  {
    tauri::async_runtime::spawn_blocking(move || {
      if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
        if let Ok(mut env) = jvm.attach_current_thread() {
          if let Ok(j_url) = env.new_string(&url) {
            let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
            let res = env.call_static_method(
              cls,
              "downloadAndInstallApk",
              "(Ljava/lang/String;)Z",
              &[jni::objects::JValue::Object(&j_url)],
            );
            clear_jni_exception(&mut env);
            if let Ok(val) = res {
              return val.z().unwrap_or(false);
            }
          }
        }
      }
      false
    })
    .await
    .unwrap_or(false)
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = url;
    false
  }
}

#[tauri::command]
fn request_attendance_permissions(need_camera: bool, need_location: bool) -> bool {
  #[cfg(target_os = "android")]
  {
    if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
      if let Ok(mut env) = jvm.attach_current_thread() {
        let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
        let res = env.call_static_method(
          cls,
          "requestAttendancePermissions",
          "(ZZ)Z",
          &[
            jni::objects::JValue::Bool(if need_camera { 1 } else { 0 }),
            jni::objects::JValue::Bool(if need_location { 1 } else { 0 }),
          ],
        );
        clear_jni_exception(&mut env);
        if let Ok(val) = res {
          return val.z().unwrap_or(false);
        }
      }
    }
    false
  }
  #[cfg(not(target_os = "android"))]
  {
    let _ = (need_camera, need_location);
    true
  }
}

#[tauri::command]
async fn install_downloaded_apk() -> bool {
  #[cfg(target_os = "android")]
  {
    tauri::async_runtime::spawn_blocking(move || {
      if let (Some(jvm), Some(bridge_cls)) = (ANDROID_JVM.get(), BRIDGE_CLASS.get()) {
        if let Ok(mut env) = jvm.attach_current_thread() {
          let cls: &jni::objects::JClass = bridge_cls.as_obj().into();
          let res = env.call_static_method(
            cls,
            "installDownloadedApk",
            "()Z",
            &[],
          );
          clear_jni_exception(&mut env);
          if let Ok(val) = res {
            return val.z().unwrap_or(false);
          }
        }
      }
      false
    })
    .await
    .unwrap_or(false)
  }
  #[cfg(not(target_os = "android"))]
  {
    false
  }
}

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_tpq_nurulkaromah_TpqFcmBridge_nativeInitBridge(
  env: jni::JNIEnv,
  class: jni::objects::JClass,
) {
  if let Ok(vm) = env.get_java_vm() {
    let _ = ANDROID_JVM.set(vm);
  }
  if let Ok(global_cls) = env.new_global_ref(&class) {
    let _ = BRIDGE_CLASS.set(global_cls);
  }
}

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_tpq_nurulkaromah_TpqFcmBridge_nativeOnNewToken(
  mut env: jni::JNIEnv,
  _class: jni::objects::JClass,
  token: jni::objects::JString,
) {
  if let Ok(vm) = env.get_java_vm() {
    let _ = ANDROID_JVM.set(vm);
  }
  if let Ok(token_jstr) = env.get_string(&token) {
    let token_str: String = token_jstr.into();
    let lock = LATEST_FCM_TOKEN.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = lock.lock() {
      *guard = Some(token_str.clone());
    }
    if let Some(app) = APP_HANDLE.get() {
      let _ = app.emit("fcm-token-received", token_str);
    }
  }
}

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_tpq_nurulkaromah_TpqFcmBridge_nativeOnChatReply(
  mut env: jni::JNIEnv,
  _class: jni::objects::JClass,
  reply_text: jni::objects::JString,
) {
  if let Ok(vm) = env.get_java_vm() {
    let _ = ANDROID_JVM.set(vm);
  }
  if let Ok(reply_jstr) = env.get_string(&reply_text) {
    let text: String = reply_jstr.into();
    if let Some(app) = APP_HANDLE.get() {
      let _ = app.emit("fcm-chat-reply", text);
    } else {
      let lock = PENDING_CHAT_REPLIES.get_or_init(|| Mutex::new(Vec::new()));
      if let Ok(mut guard) = lock.lock() {
        guard.push(text);
      }
    }
  }
}

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_tpq_nurulkaromah_TpqFcmBridge_nativeOnOpenRoute(
  mut env: jni::JNIEnv,
  _class: jni::objects::JClass,
  route: jni::objects::JString,
) {
  if let Ok(vm) = env.get_java_vm() {
    let _ = ANDROID_JVM.set(vm);
  }
  if let Ok(route_jstr) = env.get_string(&route) {
    let route_str: String = route_jstr.into();
    if let Some(app) = APP_HANDLE.get() {
      let _ = app.emit("fcm-open-route", route_str);
    } else {
      let lock = PENDING_OPEN_ROUTE.get_or_init(|| Mutex::new(None));
      if let Ok(mut guard) = lock.lock() {
        *guard = Some(route_str);
      }
    }
  }
}

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_tpq_nurulkaromah_TpqFcmBridge_nativeOnApkUpdateProgress(
  mut env: jni::JNIEnv,
  _class: jni::objects::JClass,
  payload: jni::objects::JString,
) {
  if let Ok(vm) = env.get_java_vm() {
    let _ = ANDROID_JVM.set(vm);
  }
  if let Ok(payload_jstr) = env.get_string(&payload) {
    let payload_str: String = payload_jstr.into();
    if let Some(app) = APP_HANDLE.get() {
      let _ = app.emit("apk-update-progress", payload_str);
    }
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      get_fcm_token,
      take_pending_chat_replies,
      take_pending_open_route,
      set_chat_user_context,
      show_local_notification,
      show_chat_notification,
      clear_chat_notifications,
      save_file_to_downloads,
      download_url_to_downloads,
      download_and_install_apk,
      install_downloaded_apk,
      request_attendance_permissions
    ])
    .setup(|app| {
      let handle = app.handle().clone();
      let _ = APP_HANDLE.set(handle.clone());

      if let Some(lock) = LATEST_FCM_TOKEN.get() {
        if let Ok(guard) = lock.lock() {
          if let Some(token) = guard.as_ref() {
            let _ = handle.emit("fcm-token-received", token.clone());
          }
        }
      }

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
