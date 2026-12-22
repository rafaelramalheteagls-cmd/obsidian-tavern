package dev.obsidiantavern.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.BeforeClass;
import org.junit.ClassRule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.ExtendedSSLSession;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

/** Runs the provider connection against a real TLS server on 127.0.0.1, with certificates made for each run. */
public class HttpsExchangeTest {
    private static final String HOST = "provider.test";
    private static final char[] PASSWORD = "synthetic".toCharArray();
    @ClassRule public static final TemporaryFolder folder = new TemporaryFolder();
    private static KeyStore authority, otherAuthority, valid, otherName, expired;

    @BeforeClass
    public static void certificates() throws Exception {
        authority = authority("authority");
        otherAuthority = authority("other-authority");
        valid = certificate("valid", HOST, "-1d");
        otherName = certificate("other", "other.test", "-1d");
        expired = certificate("expired", HOST, "-30d");
    }

    private static void keytool(String store, String... arguments) throws Exception {
        List<String> command = new ArrayList<>(List.of(new File(System.getProperty("java.home"), "bin/keytool").getPath()));
        Collections.addAll(command, arguments);
        Collections.addAll(command, "-storetype", "PKCS12", "-storepass", new String(PASSWORD), "-keystore", store + ".p12");
        Process process = new ProcessBuilder(command).directory(folder.getRoot()).redirectErrorStream(true)
            .redirectOutput(new File(folder.getRoot(), "keytool.log")).start();
        assertTrue(process.waitFor(60, TimeUnit.SECONDS));
        assertEquals(0, process.exitValue());
    }

    private static KeyStore load(String name) throws Exception {
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (InputStream in = new FileInputStream(new File(folder.getRoot(), name + ".p12"))) { store.load(in, PASSWORD); }
        return store;
    }

    private static KeyStore authority(String name) throws Exception {
        keytool(name, "-genkeypair", "-alias", "ca", "-keyalg", "EC", "-dname", "CN=" + name, "-ext", "bc:c",
            "-startdate", "-60d", "-validity", "90");
        keytool(name, "-exportcert", "-alias", "ca", "-file", name + ".cer");
        return load(name);
    }

    /** A server certificate for `host`, valid for 10 days from `start` and signed by the test authority. */
    private static KeyStore certificate(String name, String host, String start) throws Exception {
        keytool(name, "-genkeypair", "-alias", "server", "-keyalg", "EC", "-dname", "CN=" + host);
        keytool(name, "-certreq", "-alias", "server", "-file", name + ".csr");
        keytool("authority", "-gencert", "-alias", "ca", "-infile", name + ".csr", "-outfile", name + ".cer",
            "-ext", "san=dns:" + host, "-startdate", start, "-validity", "10");
        keytool(name, "-importcert", "-noprompt", "-alias", "ca", "-file", "authority.cer");
        keytool(name, "-importcert", "-noprompt", "-alias", "server", "-file", name + ".cer");
        return load(name);
    }

    private static SSLSocketFactory trusting(KeyStore ca) throws Exception {
        KeyStore trusted = KeyStore.getInstance("PKCS12");
        trusted.load(null, null);
        trusted.setCertificateEntry("ca", ca.getCertificate("ca"));
        TrustManagerFactory managers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        managers.init(trusted);
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, managers.getTrustManagers(), null);
        return context.getSocketFactory();
    }

    private interface Reply { void write(OutputStream out) throws Exception; }

    /** Accepts one connection, records the request and writes the reply. */
    private static final class Server implements AutoCloseable {
        final SSLServerSocket listener;
        final CompletableFuture<String> request = new CompletableFuture<>();
        volatile String name;

        Server(KeyStore store, Reply reply) throws Exception {
            KeyManagerFactory keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            keys.init(store, PASSWORD);
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(keys.getKeyManagers(), null, null);
            listener = (SSLServerSocket) context.getServerSocketFactory().createServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
            Thread thread = new Thread(() -> {
                try (SSLSocket socket = (SSLSocket) listener.accept()) {
                    socket.setSoTimeout(10000);
                    socket.startHandshake();
                    name = ((SNIHostName) ((ExtendedSSLSession) socket.getSession()).getRequestedServerNames().get(0)).getAsciiName();
                    request.complete(read(socket.getInputStream()));
                    reply.write(socket.getOutputStream());
                    socket.getOutputStream().flush();
                } catch (Exception e) {
                    request.completeExceptionally(e);
                }
            });
            thread.setDaemon(true);
            thread.start();
        }

        private static String read(InputStream in) throws IOException {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            while (true) {
                String text = bytes.toString(StandardCharsets.UTF_8);
                int end = text.indexOf("\r\n\r\n");
                if (end >= 0) {
                    int at = text.indexOf("Content-Length: ");
                    int length = at < 0 ? 0 : Integer.parseInt(text.substring(at + 16, text.indexOf("\r\n", at)));
                    if (bytes.size() >= text.substring(0, end + 4).getBytes(StandardCharsets.UTF_8).length + length) return text;
                }
                int c = in.read();
                if (c < 0) throw new IOException("closed");
                bytes.write(c);
            }
        }

        @Override public void close() throws IOException { listener.close(); }
    }

    private static class Recorder implements HttpsExchange.Listener {
        final List<String> events = new ArrayList<>();
        final ByteArrayOutputStream body = new ByteArrayOutputStream();
        @Override public void head(int status, String retryAfter) { events.add("head " + status + (retryAfter == null ? "" : " " + retryAfter)); }
        @Override public void chunk(byte[] buffer, int length) { body.write(buffer, 0, length); }
        @Override public void end() { events.add("end"); }
        @Override public void error(String code, boolean headed) { events.add("error " + code + " " + headed); }
    }

    private static Recorder get(SSLSocketFactory factory, Server server) {
        Recorder recorder = new Recorder();
        String head = HttpsExchange.requestHead(HOST, "127.0.0.1", "/v1/models", "GET", Collections.emptyMap(), null);
        // The endpoint check on the socket must be enough by itself, so this verifier accepts everything.
        new HttpsExchange(factory, (host, session) -> true, server.listener.getLocalPort())
            .run(new Socket(), HOST, "127.0.0.1", head, null, () -> false, recorder);
        return recorder;
    }

    private static Reply raw(String text) { return out -> out.write(text.getBytes(StandardCharsets.UTF_8)); }

    private static void check(String reply, String body, String... events) throws Exception {
        try (Server server = new Server(valid, raw(reply))) {
            Recorder recorder = get(trusting(authority), server);
            assertEquals(reply, List.of(events), recorder.events);
            assertEquals(reply, body, recorder.body.toString(StandardCharsets.UTF_8));
        }
    }

    // ---------- TLS ----------

    @Test
    public void sendsTheRequestWithTheOriginalHostName() throws Exception {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Authorization", "Bearer synthetic");
        String body = "{\"text\":\"Olá 🌊\"}";
        try (Server server = new Server(valid, raw("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"))) {
            Recorder recorder = new Recorder();
            new HttpsExchange(trusting(authority), (host, session) -> HOST.equals(host), server.listener.getLocalPort()).run(new Socket(), HOST, "127.0.0.1",
                HttpsExchange.requestHead(HOST, "127.0.0.1", "/v1/chat", "POST", headers, body), body, () -> false, recorder);
            assertEquals(List.of("head 200", "end"), recorder.events);
            assertEquals("POST /v1/chat HTTP/1.1\r\nHost: provider.test\r\nConnection: close\r\nAuthorization: Bearer synthetic\r\n" +
                "Content-Length: " + body.getBytes(StandardCharsets.UTF_8).length + "\r\n\r\n" + body, server.request.get(10, TimeUnit.SECONDS));
            assertEquals(HOST, server.name);
        }
    }

    private static void refused(KeyStore certificate, SSLSocketFactory factory, boolean verifier) throws Exception {
        try (Server server = new Server(certificate, raw("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nno"))) {
            Recorder recorder = new Recorder();
            new HttpsExchange(factory, (host, session) -> verifier, server.listener.getLocalPort()).run(new Socket(), HOST, "127.0.0.1",
                HttpsExchange.requestHead(HOST, "127.0.0.1", "/", "GET", Collections.singletonMap("Authorization", "Bearer synthetic"), null),
                null, () -> false, recorder);
            assertEquals(List.of("error tls false"), recorder.events);
            // The key travels in the request, so the server must never receive one.
            try { assertNull(server.request.get(10, TimeUnit.SECONDS)); }
            catch (java.util.concurrent.ExecutionException expected) { assertNotNull(expected.getCause()); }
        }
    }

    @Test public void refusesACertificateForAnotherName() throws Exception { refused(otherName, trusting(authority), true); }
    @Test public void refusesAnUntrustedCertificate() throws Exception { refused(valid, trusting(otherAuthority), true); }
    @Test public void refusesAnExpiredCertificate() throws Exception { refused(expired, trusting(authority), true); }
    @Test public void refusesWhenTheHostVerifierDisagrees() throws Exception { refused(valid, trusting(authority), false); }

    // ---------- Responses ----------

    @Test
    public void readsEveryBodyFraming() throws Exception {
        check("HTTP/1.1 200 OK\r\ncontent-length: 5\r\n\r\nhello", "hello", "head 200", "end");
        check("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nhello\r\nA;x=y\r\n, traveler\r\n0\r\nTrailer: x\r\n\r\n", "hello, traveler", "head 200", "end");
        check("HTTP/1.0 200 OK\r\n\r\nuntil close", "until close", "head 200", "end");
        check("HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 429 Slow\r\nRetry-After: 7\r\nContent-Length: 0\r\n\r\n", "", "head 429 7", "end");
    }

    @Test
    public void neverFollowsRedirects() throws Exception {
        check("HTTP/1.1 302 Found\r\nLocation: https://other.test/\r\nContent-Length: 4\r\n\r\nbody", "", "head 302");
        check("HTTP/1.1 204 No Content\r\n\r\n", "", "head 204");
    }

    @Test
    public void reportsBrokenResponses() throws Exception {
        String chunked = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n";
        check("SSH-2.0-other\r\n", "", "error network false");
        check("HTTP/1.1 abc\r\n\r\n", "", "error network false");
        check("HTTP/1.1 200 " + "x".repeat(17000) + "\r\n\r\n", "", "error network false");
        check("HTTP/1.1 200 OK\r\n" + "A: b\r\n".repeat(300) + "\r\n", "", "error network false");
        check("HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nshort", "short", "head 200", "error network true");
        check("HTTP/1.1 200 OK\r\nContent-Length: -1\r\n\r\nbody", "", "head 200", "error network true");
        check(chunked + "5\r\nhello\r\n", "hello", "head 200", "error network true");
        check(chunked + "-1\r\nhello", "", "head 200", "error network true");
        check(chunked + "zz\r\nhello", "", "head 200", "error network true");
        check(chunked + "5\r\nhelloextra\r\n0\r\n\r\n", "hello", "head 200", "error network true");
    }

    @Test
    public void passesBytesOnAsTheyArriveAndUnchanged() throws Exception {
        byte[] large = new byte[100000];
        for (int i = 0; i < large.length; i++) large[i] = (byte) (i * 31);
        CountDownLatch firstSeen = new CountDownLatch(1);
        AtomicBoolean waited = new AtomicBoolean();
        try (Server server = new Server(valid, out -> {
            out.write("HTTP/1.1 200 OK\r\nContent-Length: 100003\r\n\r\none".getBytes(StandardCharsets.UTF_8));
            out.flush();
            // The rest is sent only after the client has already passed the first bytes on.
            waited.set(firstSeen.await(10, TimeUnit.SECONDS));
            out.write(large);
        })) {
            Recorder recorder = new Recorder() {
                @Override public void chunk(byte[] buffer, int length) { super.chunk(buffer, length); firstSeen.countDown(); }
            };
            new HttpsExchange(trusting(authority), (host, session) -> true, server.listener.getLocalPort()).run(new Socket(), HOST, "127.0.0.1",
                HttpsExchange.requestHead(HOST, "127.0.0.1", "/", "GET", Collections.emptyMap(), null), null, () -> false, recorder);
            assertTrue(waited.get());
            assertEquals(List.of("head 200", "end"), recorder.events);
            byte[] all = recorder.body.toByteArray();
            assertArrayEquals(large, java.util.Arrays.copyOfRange(all, 3, all.length));
        }
    }

    // ---------- Cancel and connection errors ----------

    @Test(timeout = 20000)
    public void cancelStopsAnOpenReply() throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicBoolean cancelled = new AtomicBoolean();
        Socket socket = new Socket();
        try (Server server = new Server(valid, out -> {
            out.write("HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\npart".getBytes(StandardCharsets.UTF_8));
            out.flush();
            done.await(15, TimeUnit.SECONDS);
        })) {
            Recorder recorder = new Recorder() {
                @Override public void chunk(byte[] buffer, int length) {
                    super.chunk(buffer, length);
                    cancelled.set(true);
                    new Thread(() -> { try { socket.close(); } catch (IOException ignored) { } }).start();
                }
            };
            new HttpsExchange(trusting(authority), (host, session) -> true, server.listener.getLocalPort()).run(socket, HOST, "127.0.0.1",
                HttpsExchange.requestHead(HOST, "127.0.0.1", "/", "GET", Collections.emptyMap(), null), null, cancelled::get, recorder);
            assertEquals(List.of("head 200", "error interrupted true"), recorder.events);
        } finally {
            done.countDown();
        }
    }

    @Test
    public void reportsCancelBeforeConnectingAndRefusedConnections() throws Exception {
        int closed;
        try (Server server = new Server(valid, raw(""))) { closed = server.listener.getLocalPort(); }
        String head = HttpsExchange.requestHead(HOST, "127.0.0.1", "/", "GET", Collections.emptyMap(), null);
        HttpsExchange exchange = new HttpsExchange(trusting(authority), (host, session) -> true, closed);
        Recorder before = new Recorder(), refused = new Recorder(), address = new Recorder();
        exchange.run(new Socket(), HOST, "127.0.0.1", head, null, () -> true, before);
        exchange.run(new Socket(), HOST, "127.0.0.1", head, null, () -> false, refused);
        exchange.run(new Socket(), HOST, "127.0.0.999", head, null, () -> false, address);
        assertEquals(List.of("error interrupted false"), before.events);
        assertEquals(List.of("error network false"), refused.events);
        assertEquals(List.of("error network false"), address.events);
    }

    // ---------- Request checks ----------

    private static String with(String host, String address, String path, String method, String key, String value) {
        return HttpsExchange.requestHead(host, address, path, method, Collections.singletonMap(key, value), null);
    }

    @Test
    public void refusesUnsafeRequests() {
        assertNotNull(with(HOST, "1.2.3.4", "/v1?a=b", "GET", "X-Title", "ok"));
        assertNull(with(null, "1.2.3.4", "/", "GET", "A", "b"));
        assertNull(with("provider.test\r\nX: y", "1.2.3.4", "/", "GET", "A", "b"));
        assertNull(with(HOST, "provider.test", "/", "GET", "A", "b"));
        assertNull(with(HOST, "::1", "/", "GET", "A", "b"));
        assertNull(with(HOST, "1.2.3.4", "https://other.test/", "GET", "A", "b"));
        assertNull(with(HOST, "1.2.3.4", "/a b", "GET", "A", "b"));
        assertNull(with(HOST, "1.2.3.4", "/a\r\nX: y", "GET", "A", "b"));
        assertNull(with(HOST, "1.2.3.4", "/", "DELETE", "A", "b"));
        assertNull(with(HOST, "1.2.3.4", "/", "GET", "A", "b\r\nX: y"));
        assertNull(with(HOST, "1.2.3.4", "/", "GET", "A", "b\nX: y"));
        assertNull(with(HOST, "1.2.3.4", "/", "GET", "A", null));
        assertNull(with(HOST, "1.2.3.4", "/", "GET", "A: b\r\nC", "d"));
        for (String key : new String[]{"host", "Connection", "content-length", "Transfer-Encoding"})
            assertNull(with(HOST, "1.2.3.4", "/", "GET", key, "x"));
    }
}
