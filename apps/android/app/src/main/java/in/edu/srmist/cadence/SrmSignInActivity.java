package in.edu.srmist.cadence;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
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
    static final String EXTRA_ERROR = "error";
    private static final long TICK = 1500;
    private static final long ASK_AGAIN = 4000;
    /** About 40 seconds after SRM let the student in. */
    private static final int MOST = 9;
    private static final String PROFILE = "srm";
    private final ExecutorService background = Executors.newSingleThreadExecutor();
    private final Handler clock = new Handler(Looper.getMainLooper());
    private WebView webView;
    private View waiting;
    private String checked = "";
    private long asked;
    private int tries;
    private boolean checking;
    private boolean loginSeen;
    private String trouble = "changed";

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
        FrameLayout page = new FrameLayout(this);
        page.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        waiting = waitingView();
        page.addView(waiting, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(page, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack();
                else finish();
            }
        });

        // Always a fresh sign-in, so one student never lands in another's account.
        profile.getCookieManager().removeAllCookies(done -> {
            if (isDestroyed()) return;
            webView.loadUrl(Srm.SITE + "/");
            tick(user, agent);
        });
    }

    /** Covers SRM's own site once it lets the student in, so nobody is left wondering what to do there. */
    private View waitingView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.BLACK);
        box.setClickable(true);
        box.addView(new ProgressBar(this));
        TextView text = new TextView(this);
        text.setText("You are signed in. Going back to Cadence.");
        text.setTextColor(Color.parseColor("#F5F5F4"));
        text.setTextSize(18);
        text.setGravity(Gravity.CENTER);
        text.setPadding(48, 48, 48, 0);
        box.addView(text);
        box.setVisibility(View.GONE);
        return box;
    }

    private void tick(String user, String agent) {
        if (isDestroyed() || isFinishing()) return;
        check(user, agent);
        clock.postDelayed(() -> tick(user, agent), TICK);
    }

    /** SRM's site after signing in. Only the title and address are looked at. Pages under /accounts/ still need the student. */
    private boolean past() {
        String title = webView.getTitle();
        Uri url = Uri.parse(String.valueOf(webView.getUrl()));
        if (title == null || !srm(url)) return false;
        if (title.trim().endsWith("Login")) loginSeen = true;
        // Before a page has a title, its address stands in for one.
        return loginSeen && !title.isEmpty() && !title.trim().endsWith("Login") && !title.contains(String.valueOf(url.getHost()))
            && !String.valueOf(url.getPath()).startsWith("/accounts/");
    }

    private static boolean srm(Uri url) {
        Uri site = Uri.parse(Srm.SITE);
        return site.getScheme().equals(url.getScheme()) && site.getHost().equalsIgnoreCase(url.getHost()) && site.getPort() == url.getPort();
    }

    /** SRM decides who is signed in, so SRM is asked. */
    private void check(String user, String agent) {
        String cookies = WebViewCompat.getProfile(webView).getCookieManager().getCookie(Srm.SITE + "/srm_university/");
        boolean past = past();
        waiting.setVisibility(past ? View.VISIBLE : View.GONE);
        if (cookies == null || checking) return;
        // One slow answer must not leave the student stuck, so SRM is asked again.
        boolean again = past && System.currentTimeMillis() - asked >= ASK_AGAIN;
        if (cookies.equals(checked) && !again) return;
        if (past && ++tries > MOST) {
            setResult(RESULT_CANCELED, new Intent().putExtra(EXTRA_ERROR, trouble));
            finish();
            return;
        }
        checked = cookies;
        asked = System.currentTimeMillis();
        checking = true;
        background.execute(() -> {
            boolean in = false;
            String reason = "changed";
            try {
                JSONObject mine = Srm.cookies(cookies);
                boolean open;
                try {
                    open = Srm.read("My_Time_Table_2023_24", mine, agent) != null;
                } catch (Srm.Failed e) {
                    // A closed page still means SRM knows who is asking.
                    if (!past || !"closed".equals(e.getMessage())) throw e;
                    open = true;
                }
                if (open) {
                    Srm.connect(getApplicationContext(), user, mine, agent);
                    in = true;
                }
            } catch (Srm.Failed e) {
                reason = e.getMessage();
            } catch (JSONException | GeneralSecurityException | IOException ignored) {
                // Not in yet. Asked again soon.
            }
            boolean connected = in;
            String why = reason;
            runOnUiThread(() -> {
                checking = false;
                trouble = why;
                if (isDestroyed()) return;
                if (connected) {
                    setResult(RESULT_OK, new Intent());
                    finish();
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
        clock.removeCallbacksAndMessages(null);
        background.shutdown();
        if (webView != null) {
            webView.stopLoading();
            clean();
            webView.destroy();
        }
        super.onDestroy();
    }
}
