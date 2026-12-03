#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;

#[tauri::command]
fn battery_type_api_url() -> Result<String, String> {
    let value = std::env::var("BATTERY_TYPE_API_URL").or_else(|_| {
        // The local sidecar is deployment data, never a public repository secret.
        let file = std::env::current_exe().map_err(|e| e.to_string())?
            .with_file_name("battery_type-api.txt");
        std::fs::read_to_string(file).map_err(|e| e.to_string())
    }).unwrap_or_else(|_| {
        // UDP connect selects the route/interface but sends no datagram.
        let socket = std::net::UdpSocket::bind("0.0.0.0:0").expect("Local route selection failed");
        socket.connect("192.0.2.1:9").expect("Set BATTERY_TYPE_API_URL for the server LAN");
        format!("http://{}:5400/api", socket.local_addr().unwrap().ip())
    });
    let value = value.trim().to_owned();
    let url = tauri::Url::parse(&value).map_err(|_| "Invalid BATTERY_TYPE_API_URL")?;
    let address: std::net::Ipv4Addr = url.host_str().unwrap_or("").parse()
        .map_err(|_| "API requires a LAN IPv4 address")?;
    if !["http", "https"].contains(&url.scheme()) || !address.is_private()
        || !url.username().is_empty() || url.password().is_some()
        || url.query().is_some() || url.fragment().is_some() || url.path().trim_end_matches('/') != "/api" {
        return Err("API must be an HTTP(S) LAN IPv4 URL ending in /api".into());
    }
    Ok(value.trim_end_matches('/').into())
}
fn main() {
    let network_check = std::env::args().any(|arg| arg == "--network-check");
    let endpoint = battery_type_api_url().expect("Configure BATTERY_TYPE_API_URL for your LAN");
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![battery_type_api_url])
        .setup(move |app| {
            if network_check {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(20));
                    handle.exit(0);
                });
            } else if let Some(window) = app.get_webview_window("main") {
                window.show()?;
            }
            Ok(())
        })
        .on_page_load(move |webview, _| {
            // Earlier releases registered a web PWA worker on tauri.localhost.
            // Remove that app-owned cache even when it served an older index.html.
            let _ = webview.eval(r#"
                (async () => {
                    if (location.hostname !== 'tauri.localhost' || window.__batteryNativeCacheMigration) return;
                    window.__batteryNativeCacheMigration = true;
                    if (!('serviceWorker' in navigator)) return;
                    const registrations = await navigator.serviceWorker.getRegistrations();
                    const owned = registrations.filter(r => new URL(r.scope).origin === location.origin);
                    if (!owned.length) return;
                    await Promise.all(owned.map(r => r.unregister()));
                    const keys = await caches.keys();
                    await Promise.all(keys.filter(k => k.startsWith('workbox-')).map(k => caches.delete(k)));
                    location.reload();
                })().catch(console.error);
            "#);
            // Same packaged WebView/network stack, kept invisible for a CLI trace.
            if network_check {
                let target = serde_json::to_string(&(endpoint.clone()+"/battery_type?limit=1")).unwrap();
                let script = format!("if (!window.__batteryNetworkProbe) window.__batteryNetworkProbe = setInterval(() => fetch({target}).catch(console.error), 1000);");
                let _ = webview.eval(script);
            }
        })
        .run(tauri::generate_context!())
        .expect("battery_type native failed");
}
