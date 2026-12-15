package ar.fleteya.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.MediaStore;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceError;
import androidx.core.content.FileProvider;
import java.io.File;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;

/** Native Android shell for the existing Next.js application. No web UI is duplicated. */
public class MainActivity extends Activity {
    private static final String PREFS = "fleteya_server";
    private static final String SERVER_KEY = "server_url";
    private static final int REQUEST_LOCATION = 1001;
    private static final int REQUEST_CAMERA = 1002;
    private static final int REQUEST_FILE = 1003;
    private WebView webView;
    private SharedPreferences prefs;
    private String serverUrl = "";
    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraUri;
    private boolean capturePending;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private PermissionRequest webPermission;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        webView = new WebView(this);
        setContentView(webView);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, false);
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return handleUrl(url); }
            @Override public void onPageFinished(WebView view, String url) {
                if (url.startsWith("https://")) removeSetupBridge();
                CookieManager.getInstance().flush();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && request.getUrl().getScheme().equals("https")) showOffline();
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel();
                showOffline();
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!sameServer(origin)) { callback.invoke(origin, false, false); return; }
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false); return;
                }
                geoOrigin = origin; geoCallback = callback;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQUEST_LOCATION);
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (!sameServer(request.getOrigin().toString())) { request.deny(); return; }
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) request.grant(new String[]{resource});
                        else { webPermission = request; requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA); }
                        return;
                    }
                }
                request.deny();
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                capturePending = params.isCaptureEnabled();
                if (capturePending) {
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    if (camera.resolveActivity(getPackageManager()) != null) {
                        try {
                            File dir = new File(getCacheDir(), "photos"); dir.mkdirs();
                            File photo = File.createTempFile("package-", ".jpg", dir);
                            cameraUri = FileProvider.getUriForFile(MainActivity.this, BuildConfig.APPLICATION_ID + ".fileprovider", photo);
                            camera.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivityForResult(camera, REQUEST_FILE); return true;
                        } catch (Exception ignored) { }
                    }
                }
                Intent picker = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
                String[] accept = params.getAcceptTypes();
                if (accept != null && accept.length > 0 && !accept[0].isEmpty()) {
                    picker.setType(accept[0]);
                    if (accept.length > 1) picker.putExtra(Intent.EXTRA_MIME_TYPES, accept);
                } else picker.setType("*/*");
                picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(Intent.createChooser(picker, "Elegir archivo"), REQUEST_FILE);
                return true;
            }
            @Override public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        if (url.startsWith("about:")) return false;
                        if (handleUrl(url)) return true;
                        webView.loadUrl(url); return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popup); resultMsg.sendToTarget();
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        String saved = prefs.getString(SERVER_KEY, "");
        String configured = BuildConfig.DEFAULT_SERVER_URL;
        if (saved.isEmpty() && !configured.isEmpty()) saved = normalize(configured);
        if (saved.isEmpty()) showSetup(); else openServer(saved);
    }

    private void addSetupBridge() { webView.addJavascriptInterface(new SetupBridge(), "FleteYaNative"); }
    private void removeSetupBridge() { webView.removeJavascriptInterface("FleteYaNative"); }
    private void showSetup() {
        addSetupBridge();
        webView.loadUrl("file:///android_asset/setup.html");
    }
    private void showOffline() { addSetupBridge(); webView.loadUrl("file:///android_asset/offline.html"); }
    private void openServer(String origin) {
        if (origin == null || origin.isEmpty()) { showSetup(); return; }
        serverUrl = origin;
        removeSetupBridge();
        webView.loadUrl(origin + "/ingresar");
    }

    /** The native shell does not accept credentials or insecure URLs; only a public HTTPS origin. */
    private String normalize(String raw) {
        try {
            URI u = new URI(raw.trim());
            if (!"https".equalsIgnoreCase(u.getScheme()) || u.getHost() == null || u.getUserInfo() != null) return "";
            return new URI(u.getScheme(), null, u.getHost(), u.getPort(), null, null, null).toString();
        } catch (Exception e) { return ""; }
    }
    private boolean sameServer(String url) {
        if (serverUrl.isEmpty() || url == null) return false;
        try { URI expected = new URI(serverUrl); URI actual = new URI(url); return "https".equalsIgnoreCase(actual.getScheme()) && expected.getHost().equalsIgnoreCase(actual.getHost()); } catch (Exception e) { return false; }
    }
    private boolean paymentHost(String host) {
        return host != null && (host.equals("mercadopago.com") || host.endsWith(".mercadopago.com") || host.equals("mercadopago.com.ar") || host.endsWith(".mercadopago.com.ar") || host.equals("mercadolibre.com") || host.endsWith(".mercadolibre.com"));
    }
    private boolean handleUrl(String url) {
        if (url == null || url.startsWith("about:") || url.startsWith("file:")) return false;
        if (sameServer(url)) return false;
        Uri uri = Uri.parse(url);
        String host = uri.getHost();
        if ("https".equals(uri.getScheme()) && paymentHost(host)) return false;
        if ("https".equals(uri.getScheme()) && host != null && (host.equals("www.google.com") || host.equals("maps.google.com") || host.equals("wa.me") || host.equals("api.whatsapp.com"))) {
            return openExternal(url);
        }
        if (url.startsWith("geo:") || url.startsWith("tel:") || url.startsWith("mailto:") || url.startsWith("whatsapp:") || url.startsWith("intent:")) return openExternal(url);
        return true; // Do not silently navigate to unrelated websites.
    }
    private boolean openExternal(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { }
        return true;
    }

    public class SetupBridge {
        @JavascriptInterface public String current() { return prefs.getString(SERVER_KEY, serverUrl); }
        @JavascriptInterface public boolean save(String raw) {
            String origin = normalize(raw);
            if (origin.isEmpty()) return false;
            runOnUiThread(() -> {
                if (!origin.equals(prefs.getString(SERVER_KEY, ""))) CookieManager.getInstance().removeAllCookies(null);
                prefs.edit().putString(SERVER_KEY, origin).apply();
                openServer(origin);
            });
            return true;
        }
        @JavascriptInterface public void retry() { runOnUiThread(() -> openServer(prefs.getString(SERVER_KEY, serverUrl))); }
        @JavascriptInterface public void setup() { runOnUiThread(MainActivity.this::showSetup); }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_FILE) return;
        if (fileCallback == null) return;
        if (resultCode != Activity.RESULT_OK) { fileCallback.onReceiveValue(null); fileCallback = null; return; }
        if (capturePending && cameraUri != null) { fileCallback.onReceiveValue(new Uri[]{cameraUri}); fileCallback = null; return; }
        List<Uri> uris = new ArrayList<>();
        if (data != null && data.getClipData() != null) {
            ClipData clip = data.getClipData();
            for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
        } else if (data != null && data.getData() != null) uris.add(data.getData());
        fileCallback.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        fileCallback = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        boolean granted = grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED;
        if (code == REQUEST_LOCATION && geoCallback != null) { geoCallback.invoke(geoOrigin, granted, false); geoCallback = null; }
        if (code == REQUEST_CAMERA && webPermission != null) {
            if (granted) webPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else webPermission.deny();
            webPermission = null;
        }
    }
    private void goBack() { if (webView.canGoBack()) webView.goBack(); else finish(); }
    @Override public void onBackPressed() { if (Build.VERSION.SDK_INT < 33) goBack(); else super.onBackPressed(); }
    @Override public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Cambiar dirección de FleteYa");
        menu.add(0, 2, 1, "Reintentar conexión");
        return true;
    }
    @Override public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == 1) { showSetup(); return true; }
        if (item.getItemId() == 2) { openServer(prefs.getString(SERVER_KEY, serverUrl)); return true; }
        return super.onOptionsItemSelected(item);
    }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onDestroy() { if (webView != null) webView.destroy(); super.onDestroy(); }
}
