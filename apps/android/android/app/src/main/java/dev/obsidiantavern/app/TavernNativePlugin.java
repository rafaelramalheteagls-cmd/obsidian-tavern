package dev.obsidiantavern.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Native services for the in-app host (apps/android/src/worker):
 * - seal/open: provider keys encrypted with an AES-GCM key that never leaves the Android Keystore,
 *   bound (as associated data) to the profile id and destination.
 * - resolve/request/cancel: provider HTTPS requests to an already vetted public IPv4 address, with TLS
 *   verified for the original host name, no redirects, and the body streamed to JS as it arrives.
 *   HTTP/1.1 is spoken directly on an SSLSocket: HttpURLConnection sends no SNI when given an IP address.
 * - saveOpen/saveWrite/saveClose: writes a file the owner exports to the place they pick on the system screen.
 * - A foreground service runs while any request is open, so Samsung's app freezer does not stop a reply.
 */
@CapacitorPlugin(name = "TavernNative")
public class TavernNativePlugin extends Plugin {
    private static final String KEY_ALIAS = "tavern-provider-keys";
    private final Map<String, Socket> sockets = new ConcurrentHashMap<>();
    private final Map<String, Boolean> cancelled = new ConcurrentHashMap<>();

    // ---------- Keystore ----------

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) store.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    @PluginMethod
    public void seal(PluginCall call) {
        String text = call.getString("text"), binding = call.getString("binding");
        if (text == null || binding == null) { call.reject("credential-storage"); return; }
        byte[] plain = text.getBytes(StandardCharsets.UTF_8);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            cipher.updateAAD(binding.getBytes(StandardCharsets.UTF_8));
            byte[] iv = cipher.getIV(), sealed = cipher.doFinal(plain);
            byte[] out = new byte[1 + iv.length + sealed.length];
            out[0] = (byte) iv.length;
            System.arraycopy(iv, 0, out, 1, iv.length);
            System.arraycopy(sealed, 0, out, 1 + iv.length, sealed.length);
            JSObject result = new JSObject();
            result.put("sealed", Base64.encodeToString(out, Base64.NO_WRAP));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("credential-storage");
        } finally {
            Arrays.fill(plain, (byte) 0);
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String sealed = call.getString("sealed"), binding = call.getString("binding");
        try {
            byte[] in = Base64.decode(sealed, Base64.NO_WRAP);
            int ivLength = in[0];
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Arrays.copyOfRange(in, 1, 1 + ivLength)));
            cipher.updateAAD(binding.getBytes(StandardCharsets.UTF_8));
            byte[] plain = cipher.doFinal(in, 1 + ivLength, in.length - 1 - ivLength);
            JSObject result = new JSObject();
            result.put("text", new String(plain, StandardCharsets.UTF_8));
            Arrays.fill(plain, (byte) 0);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("credential-unavailable");
        }
    }

    // ---------- Provider requests ----------

    @PluginMethod
    public void resolve(PluginCall call) {
        String host = call.getString("host");
        new Thread(() -> {
            try {
                JSArray addresses = new JSArray();
                for (InetAddress address : InetAddress.getAllByName(host))
                    if (address instanceof Inet4Address) addresses.put(address.getHostAddress());
                JSObject result = new JSObject();
                result.put("addresses", addresses);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("dns");
            }
        }).start();
    }

    private void event(String id, String kind, JSObject data) {
        data.put("id", id);
        data.put("kind", kind);
        notifyListeners("http", data);
    }

    private static String classify(Exception e) {
        if (e instanceof SSLException) return "tls";
        if (e instanceof UnknownHostException) return "dns";
        if (e instanceof SocketTimeoutException) return "network";
        return "network";
    }

    @PluginMethod
    public void request(PluginCall call) {
        String id = call.getString("id"), host = call.getString("host"), address = call.getString("address");
        String path = call.getString("path"), method = call.getString("method", "GET"), body = call.getString("body");
        JSObject headers = call.getObject("headers", new JSObject());
        // Only a literal IPv4 address that the JS side already checked with publicAddress(), and no header injection.
        if (id == null || host == null || path == null || address == null || !address.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")
            || !host.matches("^[a-z0-9.-]{1,253}$") || !path.matches("^/[\\x21-\\x7e]*$") || !("GET".equals(method) || "POST".equals(method))) {
            call.reject("network");
            return;
        }
        StringBuilder head = new StringBuilder();
        head.append(method).append(' ').append(path).append(" HTTP/1.1\r\nHost: ").append(host).append("\r\nConnection: close\r\n");
        for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
            String key = it.next(), value = headers.getString(key);
            if (!key.matches("^[A-Za-z0-9-]{1,64}$") || value == null || value.matches("(?s).*[\\r\\n].*") ||
                key.equalsIgnoreCase("Host") || key.equalsIgnoreCase("Connection") || key.equalsIgnoreCase("Content-Length") || key.equalsIgnoreCase("Transfer-Encoding")) {
                call.reject("network");
                return;
            }
            head.append(key).append(": ").append(value).append("\r\n");
        }
        byte[] payload = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
        if (body != null) head.append("Content-Length: ").append(payload.length).append("\r\n");
        head.append("\r\n");
        call.resolve();
        started();
        new Thread(() -> {
            Socket plain = new Socket();
            SSLSocket socket = null;
            boolean headed = false;
            try {
                sockets.put(id, plain);
                if (cancelled.containsKey(id)) throw new InterruptedException();
                plain.connect(new InetSocketAddress(InetAddress.getByAddress(host, ipv4(address)), 443), 20000);
                // TLS on the socket to the vetted address, with the original host name for SNI and verification.
                socket = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(plain, host, 443, true);
                SSLParameters parameters = socket.getSSLParameters();
                parameters.setServerNames(Collections.singletonList(new SNIHostName(host)));
                parameters.setEndpointIdentificationAlgorithm("HTTPS");
                socket.setSSLParameters(parameters);
                socket.setSoTimeout(300000);
                socket.startHandshake();
                if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, socket.getSession())) throw new SSLException("host");
                OutputStream out = socket.getOutputStream();
                out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
                out.write(payload);
                out.flush();
                InputStream in = new BufferedInputStream(socket.getInputStream(), 16384);
                int status;
                Map<String, String> fields;
                do {
                    String line = readLine(in);
                    String[] parts = line.split(" ", 3);
                    if (parts.length < 2 || !parts[0].startsWith("HTTP/1.")) throw new java.io.IOException("protocol");
                    status = Integer.parseInt(parts[1]);
                    fields = readHeaders(in);
                } while (status >= 100 && status < 200);
                JSObject headEvent = new JSObject();
                headEvent.put("status", status);
                if (fields.containsKey("retry-after")) headEvent.put("retryAfter", fields.get("retry-after"));
                headed = true;
                event(id, "head", headEvent);
                if (status >= 300 && status < 400 || status == 204 || status == 205) return;
                if ("chunked".equalsIgnoreCase(fields.getOrDefault("transfer-encoding", ""))) {
                    while (true) {
                        String size = readLine(in).split(";", 2)[0].trim();
                        long length = Long.parseLong(size, 16);
                        if (length == 0) { readHeaders(in); break; }
                        copy(id, in, length);
                        readLine(in);
                    }
                } else if (fields.containsKey("content-length")) {
                    copy(id, in, Long.parseLong(fields.get("content-length").trim()));
                } else copy(id, in, -1);
                event(id, "end", new JSObject());
            } catch (Exception e) {
                JSObject error = new JSObject();
                error.put("code", cancelled.containsKey(id) ? "interrupted" : classify(e));
                error.put("headed", headed);
                event(id, "error", error);
            } finally {
                sockets.remove(id);
                cancelled.remove(id);
                try { if (socket != null) socket.close(); else plain.close(); } catch (Exception ignored) { }
                finished();
            }
        }).start();
    }

    private static byte[] ipv4(String address) {
        String[] parts = address.split("\\.");
        byte[] bytes = new byte[4];
        for (int i = 0; i < 4; i++) {
            int value = Integer.parseInt(parts[i]);
            if (value > 255) throw new IllegalArgumentException("address");
            bytes[i] = (byte) value;
        }
        return bytes;
    }

    /** One CRLF-terminated line, at most 16 KiB. */
    private static String readLine(InputStream in) throws java.io.IOException {
        StringBuilder line = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') {
                int end = line.length();
                if (end > 0 && line.charAt(end - 1) == '\r') line.setLength(end - 1);
                return line.toString();
            }
            line.append((char) c);
            if (line.length() > 16384) throw new java.io.IOException("protocol");
        }
        throw new java.io.EOFException("protocol");
    }

    private static Map<String, String> readHeaders(InputStream in) throws java.io.IOException {
        Map<String, String> fields = new HashMap<>();
        for (int count = 0; ; count++) {
            String line = readLine(in);
            if (line.isEmpty()) return fields;
            if (count > 200) throw new java.io.IOException("protocol");
            int colon = line.indexOf(':');
            if (colon > 0) fields.put(line.substring(0, colon).trim().toLowerCase(Locale.ROOT), line.substring(colon + 1).trim());
        }
    }

    /** Streams `length` bytes (or until the connection closes when negative) to JS as they arrive. */
    private void copy(String id, InputStream in, long length) throws java.io.IOException {
        byte[] buffer = new byte[16384];
        long left = length;
        while (length < 0 || left > 0) {
            int want = length < 0 ? buffer.length : (int) Math.min(buffer.length, left);
            int read = in.read(buffer, 0, want);
            if (read == -1) {
                if (length < 0) return;
                throw new java.io.EOFException("protocol");
            }
            left -= read;
            JSObject chunk = new JSObject();
            chunk.put("data", Base64.encodeToString(buffer, 0, read, Base64.NO_WRAP));
            event(id, "chunk", chunk);
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id != null) {
            cancelled.put(id, true);
            Socket socket = sockets.get(id);
            if (socket != null) new Thread(() -> { try { socket.close(); } catch (Exception ignored) { } }).start();
        }
        call.resolve();
    }

    // ---------- Save as ----------

    private OutputStream saving;
    private Uri savingTo;

    @PluginMethod
    public void saveOpen(PluginCall call) {
        String name = call.getString("name"), type = call.getString("type");
        if (name == null || type == null) { call.reject("save"); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(type).putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(call, intent, "saveOpened"); }
        catch (Exception e) { call.reject("save"); }
    }

    @ActivityCallback
    private synchronized void saveOpened(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        JSObject reply = new JSObject();
        reply.put("open", result.getResultCode() == Activity.RESULT_OK && uri != null);
        if (reply.optBoolean("open")) try {
            closeSaving(false);
            saving = getContext().getContentResolver().openOutputStream(uri, "wt");
            savingTo = uri;
            if (saving == null) throw new java.io.IOException("save");
        } catch (Exception e) {
            closeSaving(false);
            call.reject("save");
            return;
        }
        call.resolve(reply);
    }

    @PluginMethod
    public synchronized void saveWrite(PluginCall call) {
        try {
            saving.write(Base64.decode(call.getString("data"), Base64.NO_WRAP));
            call.resolve();
        } catch (Exception e) {
            call.reject("save");
        }
    }

    @PluginMethod
    public synchronized void saveClose(PluginCall call) {
        if (closeSaving(Boolean.TRUE.equals(call.getBoolean("complete")))) call.resolve();
        else call.reject("save");
    }

    /** Closes the file; an incomplete one is deleted, so a broken copy is never taken for a good one. */
    private boolean closeSaving(boolean complete) {
        boolean closed = saving != null || !complete;
        try { if (saving != null) saving.close(); } catch (Exception e) { closed = complete = false; }
        if (!complete && savingTo != null)
            try { DocumentsContract.deleteDocument(getContext().getContentResolver(), savingTo); } catch (Exception ignored) { }
        saving = null;
        savingTo = null;
        return closed;
    }

    // ---------- Foreground service while requests are open ----------

    private int active = 0;
    private boolean askedForNotifications = false;

    private synchronized void started() {
        if (active++ > 0) return;
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= 33 && !askedForNotifications && getActivity() != null &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            askedForNotifications = true;
            ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.POST_NOTIFICATIONS}, 41);
        }
        try { context.startForegroundService(new Intent(context, GenerationService.class)); }
        catch (Exception ignored) { /* The request still runs; it may stop if the app is frozen. */ }
    }

    private synchronized void finished() {
        if (--active > 0) return;
        active = 0;
        Context context = getContext();
        context.stopService(new Intent(context, GenerationService.class));
    }
}
