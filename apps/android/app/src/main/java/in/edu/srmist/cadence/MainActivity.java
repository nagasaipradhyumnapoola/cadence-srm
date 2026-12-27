package in.edu.srmist.cadence;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends AppCompatActivity {
    private static final String BASE_URL = BuildConfig.BASE_URL;
    private final ExecutorService background = Executors.newSingleThreadExecutor();
    /** Apart from the notices, so a slow check does not hold up SRM. */
    private final ExecutorService srmWork = Executors.newSingleThreadExecutor();
    private WebView webView;
    private String activePath = "/today";
    private JavaScriptReplyProxy signInReply;
    private JSONObject signInAsked;
    private final ActivityResultLauncher<Intent> signIn = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
        JavaScriptReplyProxy reply = signInReply;
        signInReply = null;
        if (reply == null) return;
        try {
            String error = result.getData() == null ? null : result.getData().getStringExtra(SrmSignInActivity.EXTRA_ERROR);
            answer(reply, signInAsked, new JSONObject().put("connected", Srm.connected(this, signInAsked.optString("user"))).putOpt("error", error));
        } catch (JSONException ignored) {
            // These values always fit.
        }
    });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#000000"));

        FrameLayout content = new FrameLayout(this);
        LinearLayout.LayoutParams contentLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        );
        root.addView(content, contentLp);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#000000"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ws.setUserAgentString(ws.getUserAgentString() + " CadenceAndroid/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            // Pulling down is how sheets close in the web app, so there is no pull to refresh. This page offers a retry.
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (!request.isForMainFrame()) return;
                String url = request.getUrl().toString().replace("'", "%27").replace("\"", "%22").replace("<", "%3C");
                view.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'>"
                    + "<body style='background:#000000;color:#f5f5f4;font-family:sans-serif;display:grid;place-content:center;gap:16px;height:90vh;text-align:center'>"
                    + "<h1 style='margin:0'>No connection</h1><p style='margin:0'>Cadence did not load. Check your internet.</p>"
                    + "<a style='background:#47f55a;color:#04121a;padding:16px 28px;border-radius:99px;text-decoration:none' href='" + url + "'>Try again</a>", "text/html", "utf-8", url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u.getScheme() != null && (u.getScheme().equals("http") || u.getScheme().equals("https"))) {
                    if (Uri.parse(BASE_URL).getHost().equalsIgnoreCase(u.getHost())) {
                        return false;
                    }
                    startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, u));
                    return true;
                }
                return false;
            }
        });

        // Only our own site may talk to the app, never a page shown inside it.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "cadenceDevice", Collections.singleton(BASE_URL), (view, message, origin, mainFrame, reply) -> {
                if (!mainFrame || message.getData() == null) return;
                try {
                    JSONObject asked = new JSONObject(message.getData());
                    if (asked.optString("type").startsWith("srm.")) onSrmMessage(asked, reply);
                    else {
                        onSiteMessage(asked);
                        answer(reply, asked, null);
                    }
                } catch (JSONException ignored) {
                    // Not a message this version knows.
                }
            });
        }

        content.addView(webView);

        setContentView(root);

        String asked = pathOf(getIntent());
        if (asked != null) activePath = asked;
        webView.loadUrl(BASE_URL + activePath);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack();
                else finish();
            }
        });
    }

    /** The website puts the id on every message, to match answers that come late. */
    private void answer(JavaScriptReplyProxy reply, JSONObject asked, JSONObject srm) throws JSONException {
        reply.postMessage(new JSONObject().put("id", asked.optInt("id")).put("allowed", Notices.allowed(this)).putOpt("srm", srm).toString());
    }

    private void onSrmMessage(JSONObject asked, JavaScriptReplyProxy reply) throws JSONException {
        String user = asked.optString("user");
        if (!SrmSignInActivity.supported()) {
            answer(reply, asked, new JSONObject().put("connected", false).put("error", "unsupported"));
            return;
        }
        if (asked.optString("type").equals("srm.signin")) {
            if (user.isEmpty() || signInReply != null) {
                answer(reply, asked, new JSONObject().put("connected", false));
                return;
            }
            signInReply = reply;
            signInAsked = asked;
            signIn.launch(new Intent(this, SrmSignInActivity.class).putExtra(SrmSignInActivity.EXTRA_USER, user));
            return;
        }
        srmWork.execute(() -> {
            JSONObject srm = new JSONObject();
            try {
                if (asked.optString("type").equals("srm.disconnect")) Srm.forget(this);
                if (asked.optString("type").equals("srm.page")) {
                    try {
                        srm.put("html", Srm.page(this, user, asked.optString("page")));
                    } catch (Srm.Failed e) {
                        srm.put("error", e.getMessage());
                    }
                }
                srm.put("connected", Srm.connected(this, user));
            } catch (JSONException ignored) {
                // These values always fit.
            }
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                try {
                    answer(reply, asked, srm);
                } catch (JSONException ignored) {
                    // Same.
                }
            });
        });
    }

    private void onSiteMessage(JSONObject message) {
        switch (message.optString("type")) {
            case "key":
                Notices.start(this, message.optString("key"));
                // Someone has just signed in. Android itself writes this down only now and then.
                CookieManager.getInstance().flush();
                // Asked once someone has signed in, when it is clear what the notices are for.
                if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
                }
                background.execute(() -> Notices.check(getApplicationContext()));
                break;
            case "clear":
                Notices.stop(this);
                break;
            case "check":
                background.execute(() -> Notices.check(getApplicationContext()));
                break;
            case "settings":
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                break;
            default:
                break;
        }
    }

    /** The page a notice or link asks for. Always on our own site. */
    private static String pathOf(Intent intent) {
        if (intent == null) return null;
        String path = intent.getStringExtra(Notices.EXTRA_PATH);
        if (path == null && intent.getData() != null) path = intent.getData().getPath();
        return path != null && path.matches("/[^/\\\\].*") ? path : null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String path = pathOf(intent);
        if (path != null) webView.loadUrl(BASE_URL + path);
    }

    @Override
    protected void onDestroy() {
        // A page left open keeps running and talks to a screen that is gone.
        ((ViewGroup) webView.getParent()).removeView(webView);
        webView.destroy();
        background.shutdown();
        srmWork.shutdown();
        super.onDestroy();
    }

    @Override
    protected void onPause() {
        // Closing the app right after signing in must not sign the student out.
        CookieManager.getInstance().flush();
        super.onPause();
    }
}
