package io.github.ardelyo.flightio;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;

/** Shows the packaged game full screen. Every file comes from the app's own assets. */
public final class MainActivity extends ComponentActivity {
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = "https://" + HOST + "/index.html";
    /** Import maps, :has() and dvh, which the game relies on, all work from here. */
    private static final int OLDEST_WEBVIEW = 108;

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams at = getWindow().getAttributes();
            at.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(at);
        }
        if (webViewVersion() < OLDEST_WEBVIEW) {
            askForUpdate();
            return;
        }
        startGame();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (web == null) { moveTaskToBack(true); return; }
                web.evaluateJavascript("window.__back ? window.__back() : false", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });
    }

    private void startGame() {
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.sky));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // the cockpit has fixed sizes; large system text would break it
        WebViewAssetLoader files = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return files.shouldInterceptRequest(r.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                open(r.getUrl()); // the privacy policy opens in the browser
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // Android took the page's memory back: start it again instead of crashing
                web = null;
                v.destroy();
                recreate();
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(START);
    }

    private int webViewVersion() {
        PackageInfo p = WebViewCompat.getCurrentWebViewPackage(this);
        try {
            return p == null ? 0 : Integer.parseInt(p.versionName.split("\\.")[0]);
        } catch (RuntimeException unknownFormat) {
            return OLDEST_WEBVIEW;
        }
    }

    private void askForUpdate() {
        new AlertDialog.Builder(this).setMessage(R.string.old_webview).setCancelable(false)
                .setPositiveButton(R.string.update, (d, w) -> {
                    open(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview"));
                    finish();
                })
                .setNegativeButton(R.string.close, (d, w) -> finish()).show();
    }

    private void open(Uri page) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, page));
        } catch (ActivityNotFoundException noBrowser) {
            // nothing on the phone can show a page
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    protected void onPause() {
        // sent to the background mid-flight: wait in the menu, not in a crater
        if (web != null) {
            web.evaluateJavascript("window.__pause && window.__pause()", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
