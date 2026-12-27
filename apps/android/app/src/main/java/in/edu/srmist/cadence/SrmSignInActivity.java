package in.edu.srmist.cadence;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.android.material.appbar.MaterialToolbar;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * SRM's own sign-in page, in a browser of its own. CAPTCHA, codes and wrong passwords are between SRM and the student.
 * Nothing is added to the page and nothing typed on it is read. It closes by itself once SRM lets the student in.
 */
public class SrmSignInActivity extends AppCompatActivity {
    static final String EXTRA_USER = "user";
    private static final String PROFILE = "srm";
    private final ExecutorService background = Executors.newSingleThreadExecutor();
    private WebView webView;
    private String checked = "";
    private boolean checking;
    private boolean again;

    static boolean supported() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String user = getIntent().getStringExtra(EXTRA_USER);
        if (user == null || !supported()) {
            finish();
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        root.setFitsSystemWindows(true);

        MaterialToolbar bar = new MaterialToolbar(this);
        bar.setBackgroundColor(Color.BLACK);
        bar.setTitle("Sign in to SRM");
        bar.setTitleTextColor(Color.parseColor("#F5F5F4"));
        bar.setSubtitle(Uri.parse(Srm.SITE).getHost());
        bar.setSubtitleTextColor(Color.parseColor("#A8A8A3"));
        bar.setNavigationIcon(androidx.appcompat.R.drawable.abc_ic_clear_material);
        bar.setNavigationContentDescription("Close");
        bar.setNavigationOnClickListener(v -> finish());
        root.addView(bar);

        ProgressBar progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        root.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        webView = new WebView(this);
        // Its own cookies, kept apart from Cadence's.
        WebViewCompat.setProfile(webView, PROFILE);
        Profile profile = WebViewCompat.getProfile(webView);
        profile.getCookieManager().setAcceptCookie(true);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        String agent = settings.getUserAgentString();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame() || srm(request.getUrl())) return false;
                Toast.makeText(SrmSignInActivity.this, "Only SRM's own site opens here.", Toast.LENGTH_LONG).show();
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.INVISIBLE);
                if (srm(Uri.parse(url))) check(user, agent);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                view.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'>"
                    + "<body style='background:#000;color:#f5f5f4;font-family:sans-serif;display:grid;place-content:center;gap:16px;height:90vh;text-align:center'>"
                    + "<h1 style='margin:0'>SRM did not load</h1><p style='margin:0'>Check your internet, or try again later.</p>"
                    + "<a style='background:#47f55a;color:#04121a;padding:16px 28px;border-radius:99px;text-decoration:none' href='" + Srm.SITE + "/'>Try again</a>", "text/html", "utf-8", null);
            }
        });
        root.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack();
                else finish();
            }
        });

        // Always a fresh sign-in, so one student never lands in another's account.
        profile.getCookieManager().removeAllCookies(done -> webView.loadUrl(Srm.SITE + "/"));
    }

    private static boolean srm(Uri url) {
        Uri site = Uri.parse(Srm.SITE);
        return site.getScheme().equals(url.getScheme()) && site.getHost().equalsIgnoreCase(url.getHost()) && site.getPort() == url.getPort();
    }

    /** SRM decides who is signed in, so SRM is asked. */
    private void check(String user, String agent) {
        String cookies = WebViewCompat.getProfile(webView).getCookieManager().getCookie(Srm.SITE + "/srm_university/");
        if (cookies == null || cookies.equals(checked)) return;
        if (checking) {
            again = true;
            return;
        }
        checked = cookies;
        checking = true;
        background.execute(() -> {
            boolean in = false;
            try {
                JSONObject mine = Srm.cookies(cookies);
                if (Srm.read("My_Attendance", mine, agent) != null) {
                    Srm.connect(getApplicationContext(), user, mine, agent);
                    in = true;
                }
            } catch (Srm.Failed | JSONException | GeneralSecurityException | IOException ignored) {
                // Not in yet. The next page SRM shows is checked again.
            }
            boolean connected = in;
            runOnUiThread(() -> {
                checking = false;
                if (isDestroyed()) return;
                if (connected) {
                    setResult(RESULT_OK, new Intent());
                    finish();
                } else if (again) {
                    again = false;
                    check(user, agent);
                }
            });
        });
    }

    /** The saved session is the only copy left on the phone. */
    static void clean() {
        if (!supported()) return;
        Profile profile = ProfileStore.getInstance().getProfile(PROFILE);
        if (profile == null) return;
        CookieManager cookies = profile.getCookieManager();
        cookies.removeAllCookies(null);
        cookies.flush();
        profile.getWebStorage().deleteAllData();
    }

    @Override
    protected void onDestroy() {
        background.shutdown();
        if (webView != null) {
            webView.stopLoading();
            clean();
            webView.destroy();
        }
        super.onDestroy();
    }
}
