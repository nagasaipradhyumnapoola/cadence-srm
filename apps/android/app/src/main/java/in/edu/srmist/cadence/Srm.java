package in.edu.srmist.cadence;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The student's own SRM Academia session on this phone. It only ever reads pages.
 *
 * The password is typed on SRM's page and never seen here. The session is locked with a key that cannot leave
 * the phone, belongs to one Cadence account, and is never sent to Cadence, to a log, or to the web page.
 */
final class Srm {
    static final String SITE = BuildConfig.SRM_URL;
    private static final String PAGES = SITE + "/srm_university/academia-academic-services/page/";
    private static final String KEY = "srm_session";
    private static final Pattern SIGN_IN = Pattern.compile("id=\"signinPage\"|<title>[^<]*Login\\s*</title>");
    /** Only a signed in student gets these. */
    private static final Pattern CONTENT = Pattern.compile("pageSanitizer\\.sanitize\\(|zc-pb-embed-placeholder-content");
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final long GAP = 1000;
    private static final int PER_HOUR = 20;

    static final class Failed extends Exception {
        Failed(String reason) {
            super(reason);
        }
    }

    private Srm() {}

    private static SharedPreferences saved(Context context) {
        return context.getSharedPreferences("srm", Context.MODE_PRIVATE);
    }

    /** False for everyone but the account that signed in. */
    static synchronized boolean connected(Context context, String user) {
        JSONObject session = load(context);
        return session != null && !user.isEmpty() && user.equals(session.optString("user"));
    }

    static synchronized void connect(Context context, String user, JSONObject cookies, String agent) throws JSONException, GeneralSecurityException, IOException {
        save(context, new JSONObject().put("user", user).put("agent", agent).put("cookies", cookies));
    }

    static synchronized void forget(Context context) {
        saved(context).edit().remove("session").apply();
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            store.deleteEntry(KEY);
        } catch (GeneralSecurityException | IOException ignored) {
            // The locked session is gone already, so the key opens nothing.
        }
    }

    /** One page of the student's own account. */
    static synchronized String page(Context context, String user, String page) throws Failed {
        JSONObject session = load(context);
        if (session == null || !user.equals(session.optString("user"))) throw new Failed("signed_out");
        waitForTurn(context);
        JSONObject cookies = session.optJSONObject("cookies");
        String before = String.valueOf(cookies);
        String html = read(page, cookies, session.optString("agent"));
        if (html == null) {
            forget(context);
            throw new Failed("signed_out");
        }
        if (!before.equals(cookies.toString())) {
            try {
                save(context, session);
            } catch (GeneralSecurityException | IOException ignored) {
                // The older cookies stay. At worst the student signs in sooner.
            }
        }
        return html;
    }

    /** Null when SRM answers with its sign-in page. Cookies SRM renews are put into the given ones. */
    static String read(String page, JSONObject cookies, String agent) throws Failed {
        // Only the student's own pages, and never another address.
        if (cookies == null || !page.matches("My_[A-Za-z0-9_]{1,60}")) throw new Failed("server");
        HttpURLConnection http = null;
        try {
            URL url = new URL(PAGES + page);
            int code;
            for (int hops = 0; ; hops++) {
                http = (HttpURLConnection) url.openConnection();
                http.setInstanceFollowRedirects(false);
                http.setConnectTimeout(15000);
                http.setReadTimeout(25000);
                http.setUseCaches(false);
                http.setRequestProperty("User-Agent", agent);
                http.setRequestProperty("Accept", "text/html,application/xhtml+xml");
                http.setRequestProperty("Cookie", header(cookies));
                code = http.getResponseCode();
                keep(cookies, http.getHeaderFields());
                String next = http.getHeaderField("Location");
                if (code < 300 || code >= 400) break;
                if (next == null || hops == 3) return null;
                url = new URL(url, next);
                // The session goes to SRM and nowhere else.
                if (!url.toString().startsWith(SITE + "/")) return null;
                http.disconnect();
            }
            if (BuildConfig.DEBUG) android.util.Log.d("CadenceSrm", page + ": answer " + code);
            if (code == 401) return null;
            // SRM closes some pages between semesters. A signed out student gets the sign-in page instead, never this.
            if (code == 403) throw new Failed("closed");
            if (code != 200) throw new Failed("server");
            String html = body(http.getInputStream());
            // SRM shows its sign-in page with a normal answer, so the page itself has to be looked at.
            boolean in = CONTENT.matcher(html).find() || !SIGN_IN.matcher(html).find();
            if (BuildConfig.DEBUG) android.util.Log.d("CadenceSrm", page + ": " + html.length() + " letters, signed in: " + in);
            return in ? html : null;
        } catch (IOException e) {
            throw new Failed("offline");
        } finally {
            if (http != null) http.disconnect();
        }
    }

    static JSONObject cookies(String header) throws JSONException {
        JSONObject cookies = new JSONObject();
        for (String part : header == null ? new String[0] : header.split(";")) {
            int at = part.indexOf('=');
            if (at > 0) cookies.put(part.substring(0, at).trim(), part.substring(at + 1).trim());
        }
        return cookies;
    }

    private static String header(JSONObject cookies) {
        StringBuilder out = new StringBuilder();
        for (java.util.Iterator<String> names = cookies.keys(); names.hasNext(); ) {
            String name = names.next();
            if (out.length() > 0) out.append("; ");
            out.append(name).append('=').append(cookies.optString(name));
        }
        return out.toString();
    }

    private static void keep(JSONObject cookies, Map<String, List<String>> headers) {
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (!"Set-Cookie".equalsIgnoreCase(entry.getKey())) continue;
            for (String line : entry.getValue()) {
                String first = line.split(";", 2)[0];
                int at = first.indexOf('=');
                if (at < 1) continue;
                String name = first.substring(0, at).trim();
                try {
                    if (line.toLowerCase(java.util.Locale.ROOT).contains("max-age=0") || at == first.length() - 1) cookies.remove(name);
                    else cookies.put(name, first.substring(at + 1).trim());
                } catch (JSONException ignored) {
                    // Keeps the older one.
                }
            }
        }
    }

    private static String body(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0; ) {
            if (out.size() + n > MAX_BYTES) throw new IOException("too big");
            out.write(part, 0, n);
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    /** One page a second and a few an hour, however often the site asks. */
    private static void waitForTurn(Context context) throws Failed {
        long now = System.currentTimeMillis();
        JSONArray recent = new JSONArray();
        long last = 0;
        try {
            JSONArray all = new JSONArray(saved(context).getString("reads", "[]"));
            for (int i = 0; i < all.length(); i++) {
                long at = all.getLong(i);
                if (at > now - 3600_000 && at <= now) {
                    recent.put(at);
                    last = Math.max(last, at);
                }
            }
        } catch (JSONException ignored) {
            // Counts from zero.
        }
        if (recent.length() >= PER_HOUR) throw new Failed("busy");
        if (now - last < GAP) {
            try {
                Thread.sleep(GAP - (now - last));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new Failed("offline");
            }
        }
        recent.put(System.currentTimeMillis());
        saved(context).edit().putString("reads", recent.toString()).apply();
    }

    private static JSONObject load(Context context) {
        String locked = saved(context).getString("session", null);
        if (locked == null) return null;
        try {
            byte[] all = Base64.decode(locked, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12));
            return new JSONObject(new String(cipher.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8));
        } catch (GeneralSecurityException | IOException | JSONException | IllegalArgumentException e) {
            // The phone's lock changed or the file is damaged. The student signs in again.
            forget(context);
            return null;
        }
    }

    private static void save(Context context, JSONObject session) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] locked = cipher.doFinal(session.toString().getBytes(StandardCharsets.UTF_8));
        byte[] all = new byte[12 + locked.length];
        System.arraycopy(cipher.getIV(), 0, all, 0, 12);
        System.arraycopy(locked, 0, all, 12, locked.length);
        saved(context).edit().putString("session", Base64.encodeToString(all, Base64.NO_WRAP)).apply();
    }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(KEY, null);
        if (key != null) return key;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return maker.generateKey();
    }
}
