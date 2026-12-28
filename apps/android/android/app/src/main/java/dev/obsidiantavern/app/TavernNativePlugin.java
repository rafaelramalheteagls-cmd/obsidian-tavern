package dev.obsidiantavern.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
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

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocketFactory;

/**
 * Native services for the in-app host (apps/android/src/worker):
 * - seal/open: provider keys encrypted with an AES-GCM key that never leaves the Android Keystore,
 *   bound (as associated data) to the profile id and destination.
 * - resolve/request/cancel: provider HTTPS requests to an already vetted public IPv4 address, with TLS
 *   verified for the original host name, no redirects, and the body streamed to JS as it arrives.
 *   HttpsExchange speaks HTTP/1.1 directly on an SSLSocket: HttpURLConnection sends no SNI when given an IP address.
 * - saveOpen/saveWrite/saveClose: writes a file the owner exports to the place they pick on the system screen.
 * - copies*: automatic copies of the library, in the app's own files or in a folder the owner picked (CopyFolder).
 * - library*: a short note that a library exists, outside the storage of the page, so that a start without one is noticed.
 * - alert*: a notification that a reply ended, shown only while the app is out of sight. Android pauses the page about a minute
 *   after that, so the page leaves the two sentences here first (alertArm) and this side speaks when the page does not.
 * - speech*: reads a message aloud with a voice of the phone that needs no internet.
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

    @PluginMethod
    public void request(PluginCall call) {
        String id = call.getString("id"), host = call.getString("host"), address = call.getString("address");
        String path = call.getString("path"), method = call.getString("method", "GET"), body = call.getString("body");
        JSObject headers = call.getObject("headers", new JSObject());
        Map<String, String> fields = new LinkedHashMap<>();
        for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
            String key = it.next();
            fields.put(key, headers.getString(key));
        }
        // Only a literal IPv4 address that the JS side already checked with publicAddress(), and no header injection.
        String head = id == null ? null : HttpsExchange.requestHead(host, address, path, method, fields, body);
        if (head == null) {
            call.reject("network");
            return;
        }
        call.resolve();
        started();
        new Thread(() -> {
            Socket socket = new Socket();
            boolean[] failed = { false };
            sockets.put(id, socket);
            try {
                new HttpsExchange((SSLSocketFactory) SSLSocketFactory.getDefault(), HttpsURLConnection.getDefaultHostnameVerifier(), 443)
                    .run(socket, host, address, head, body, () -> cancelled.containsKey(id), new HttpsExchange.Listener() {
                        @Override public void head(int status, String retryAfter) {
                            failed[0] = status >= 400;
                            JSObject data = new JSObject();
                            data.put("status", status);
                            if (retryAfter != null) data.put("retryAfter", retryAfter);
                            event(id, "head", data);
                        }
                        @Override public void chunk(byte[] buffer, int length) {
                            JSObject data = new JSObject();
                            data.put("data", Base64.encodeToString(buffer, 0, length, Base64.NO_WRAP));
                            event(id, "chunk", data);
                        }
                        @Override public void end() { event(id, "end", new JSObject()); }
                        @Override public void error(String code, boolean headed) {
                            failed[0] = true;
                            JSObject data = new JSObject();
                            data.put("code", code);
                            data.put("headed", headed);
                            event(id, "error", data);
                        }
                    });
            } finally {
                sockets.remove(id);
                cancelled.remove(id);
                speakForThePage(failed[0]);
                finished();
            }
        }).start();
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

    // ---------- Automatic copies ----------

    private CopyFolder copies;

    private synchronized CopyFolder copies() {
        if (copies == null) copies = new CopyFolder(getContext(), new java.io.File(getContext().getFilesDir(), "copies"));
        return copies;
    }

    private interface CopyWork { JSObject run(CopyFolder copies) throws Exception; }

    private synchronized void copies(PluginCall call, CopyWork work) {
        try { call.resolve(work.run(copies())); }
        catch (Exception e) { call.reject("copies"); }
    }

    /** Opens the system screen; the app keeps access to the picked folder and to nothing else. */
    @PluginMethod
    public void copiesPick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try { startActivityForResult(call, intent, "copiesPicked"); }
        catch (Exception e) { call.reject("copies"); }
    }

    @ActivityCallback
    private void copiesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { call.resolve(new JSObject()); return; }
        copies(call, folder -> {
            folder.take(uri);
            JSObject reply = new JSObject();
            reply.put("folder", uri.toString());
            return reply;
        });
    }

    @PluginMethod
    public void copiesCheck(PluginCall call) {
        copies(call, folder -> { folder.check(call.getString("folder")); return new JSObject(); });
    }

    @PluginMethod
    public void copiesKeep(PluginCall call) {
        copies(call, folder -> { folder.keepOnly(call.getString("folder")); return new JSObject(); });
    }

    @PluginMethod
    public void copiesList(PluginCall call) {
        copies(call, folder -> {
            JSArray files = new JSArray();
            for (CopyFolder.Entry entry : folder.list(call.getString("folder"))) {
                JSObject file = new JSObject();
                file.put("name", entry.name);
                file.put("bytes", entry.bytes);
                files.put(file);
            }
            JSObject reply = new JSObject();
            reply.put("files", files);
            return reply;
        });
    }

    @PluginMethod
    public void copiesBegin(PluginCall call) {
        copies(call, folder -> { folder.begin(call.getString("folder"), call.getString("name")); return new JSObject(); });
    }

    @PluginMethod
    public void copiesWrite(PluginCall call) {
        copies(call, folder -> { folder.write(Base64.decode(call.getString("data"), Base64.NO_WRAP)); return new JSObject(); });
    }

    /** `step` is "written" (closed, ready to be read back), "keep" (gets its name) or "drop". */
    @PluginMethod
    public void copiesEnd(PluginCall call) {
        copies(call, folder -> { folder.end(call.getString("step")); return new JSObject(); });
    }

    @PluginMethod
    public void copiesRead(PluginCall call) {
        copies(call, folder -> {
            byte[] data = folder.read(call.getString("folder"), call.getString("name"), call.getData().getLong("at"), call.getInt("length", 0));
            JSObject reply = new JSObject();
            reply.put("data", Base64.encodeToString(data, Base64.NO_WRAP));
            return reply;
        });
    }

    @PluginMethod
    public void copiesRemove(PluginCall call) {
        copies(call, folder -> { folder.remove(call.getString("folder"), call.getString("name")); return new JSObject(); });
    }

    // ---------- What is known of the library outside the page ----------

    private LibraryNote note() { return new LibraryNote(new java.io.File(getContext().getFilesDir(), "library-note.json")); }

    /** The WebView keeps the storage of the page here. Its place is not promised, so finding nothing must not be an error. */
    private OldFiles oldFiles() {
        java.io.File data = getContext().getDataDir();
        return new OldFiles(new java.io.File(data, "app_webview/Default/File System"), new java.io.File(getContext().getFilesDir(), "kept-storage"));
    }

    @PluginMethod
    public void libraryTrace(PluginCall call) {
        copies(call, folder -> {
            JSObject reply = new JSObject();
            String text = note().read();
            if (text != null) reply.put("note", text);
            JSArray folders = new JSArray();
            for (String held : folder.held()) folders.put(held);
            reply.put("folders", folders);
            reply.put("remains", oldFiles().found());
            return reply;
        });
    }

    /** Before an empty library is started where the browser lost the old one. */
    @PluginMethod
    public void libraryKeep(PluginCall call) {
        copies(call, folder -> new JSObject().put("files", oldFiles().keep(String.valueOf(System.currentTimeMillis()))));
    }

    @PluginMethod
    public void libraryNote(PluginCall call) {
        copies(call, folder -> { note().write(call.getString("text", "")); return new JSObject(); });
    }

    // ---------- A reply ended while the app was out of sight ----------

    private static final String REPLIES = "replies";
    private static final int REPLY = 2;
    /** How long the page has to answer for a reply that ended. */
    private static final long PAGE_MS = 4000;
    private volatile String[] armed = null;
    private volatile boolean shown = true;

    /** A reply starts. `ready` and `failed` are the page's own short sentences, never part of the story: a locked screen shows them. */
    @PluginMethod
    public void alertArm(PluginCall call) {
        armed = new String[]{call.getString("ready", ""), call.getString("failed", "")};
        getContext().getSystemService(NotificationManager.class).cancel(REPLY);
        call.resolve();
    }

    /** The page took care of the reply; with a `text`, by asking for the notification. */
    @PluginMethod
    public void alertEnd(PluginCall call) {
        armed = null;
        String text = call.getString("text");
        if (text != null) notice(text);
        call.resolve();
    }

    /** Runs on the request's own thread before the service may stop, so the app is still awake. */
    private void speakForThePage(boolean failed) {
        String[] texts = armed;
        if (texts == null || shown) return;
        try { Thread.sleep(PAGE_MS); } catch (InterruptedException ignored) { return; }
        synchronized (this) {
            // Answered, back in sight, or another request goes on with the reply.
            if (armed != texts || shown || active > 1) return;
            armed = null;
        }
        notice(texts[failed ? 1 : 0]);
    }

    private void notice(String text) {
        Context context = getContext();
        boolean portuguese = context.getResources().getConfiguration().getLocales().get(0).getLanguage().equals("pt");
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(REPLIES, portuguese ? "Resposta pronta" : "Reply ready", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(context, MainActivity.class).setAction(REPLIES).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        manager.notify(REPLY, new Notification.Builder(context, REPLIES)
            .setContentTitle("Obsidian Tavern")
            .setContentText(text.substring(0, Math.min(text.length(), 80)))
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .build());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (REPLIES.equals(intent.getAction())) notifyListeners("alert", new JSObject());
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        shown = false;
    }

    /** Back in the app, the notice has nothing more to tell. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        shown = true;
        getContext().getSystemService(NotificationManager.class).cancel(REPLY);
    }

    // ---------- Reading aloud ----------

    private interface Speaking { void with(TextToSpeech speech); }

    private TextToSpeech speech = null;
    private boolean speechReady = false;
    private final List<Speaking> speechWaiting = new ArrayList<>();
    private volatile String reading = null;

    /** Starts the speech engine of the phone at the first use. `task` gets null when there is none. Main thread only. */
    private void speech(Speaking task) {
        if (speechReady) { task.with(speech); return; }
        speechWaiting.add(task);
        if (speech != null) return;
        // Posted, because a phone without an engine answers inside the constructor, before `speech` is set.
        speech = new TextToSpeech(getContext(), status -> new Handler(Looper.getMainLooper()).post(() -> {
            TextToSpeech engine = status == TextToSpeech.SUCCESS ? speech : null;
            speechReady = engine != null;
            if (engine == null) speech = null;
            else engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { if (id.endsWith(".last")) ended(id, "done"); }
                @Override public void onError(String id) { ended(id, "failed"); }
                @Override public void onError(String id, int code) { ended(id, "failed"); }
            });
            List<Speaking> tasks = new ArrayList<>(speechWaiting);
            speechWaiting.clear();
            for (Speaking each : tasks) each.with(engine);
        }));
    }

    /** `utterance` is the reading's id and a part. A reading that was stopped or replaced has nothing more to tell. */
    private void ended(String utterance, String outcome) {
        String id = utterance.substring(0, utterance.lastIndexOf('.'));
        if (!id.equals(reading)) return;
        reading = null;
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("outcome", outcome);
        notifyListeners("speech", data);
    }

    /** Only voices that are installed and work on the phone: a network voice would send the story away. */
    private static List<Voice> localVoices(TextToSpeech engine) {
        List<Voice> local = new ArrayList<>();
        if (engine == null || engine.getVoices() == null) return local;
        for (Voice voice : engine.getVoices())
            if (!voice.isNetworkConnectionRequired() && !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) local.add(voice);
        local.sort((a, b) -> a.getName().compareTo(b.getName()));
        return local;
    }

    @PluginMethod
    public void speechVoices(PluginCall call) {
        getActivity().runOnUiThread(() -> speech(engine -> {
            JSArray voices = new JSArray();
            for (Voice voice : localVoices(engine)) {
                JSObject item = new JSObject();
                item.put("id", voice.getName());
                item.put("name", voice.getName());
                item.put("language", voice.getLocale().toLanguageTag());
                voices.put(item);
            }
            JSObject reply = new JSObject();
            reply.put("voices", voices);
            call.resolve(reply);
        }));
    }

    @PluginMethod
    public void speechStart(PluginCall call) {
        String id = call.getString("id", ""), name = call.getString("voice", "");
        JSArray texts = call.getArray("texts", new JSArray());
        float rate = Math.max(0.5f, Math.min(2f, call.getFloat("rate", 1f)));
        getActivity().runOnUiThread(() -> speech(engine -> {
            Voice chosen = null;
            for (Voice voice : localVoices(engine)) if (voice.getName().equals(name)) chosen = voice;
            if (chosen == null || texts.length() == 0) { call.reject("voice"); return; }
            reading = null;
            engine.stop();
            engine.setVoice(chosen);
            engine.setSpeechRate(rate);
            reading = id;
            // All of it goes to the engine at once, which goes on while Android pauses this app.
            for (int i = 0; i < texts.length(); i++) {
                String part = id + "." + (i == texts.length() - 1 ? "last" : i);
                if (engine.speak(texts.optString(i), TextToSpeech.QUEUE_ADD, new Bundle(), part) != TextToSpeech.SUCCESS) {
                    reading = null;
                    engine.stop();
                    call.reject("voice");
                    return;
                }
            }
            call.resolve();
        }));
    }

    @PluginMethod
    public void speechStop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            reading = null;
            if (speech != null && speechReady) speech.stop();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        reading = null;
        if (speech != null) speech.shutdown();
        super.handleOnDestroy();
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
