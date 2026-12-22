package dev.obsidiantavern.app;

import java.io.BufferedInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.BooleanSupplier;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * One HTTP/1.1 request over TLS to an already vetted IPv4 address, with SNI and certificate checks for the
 * original host name and no redirects. No Android classes, so HttpsExchangeTest runs it on a plain JVM.
 */
final class HttpsExchange {
    interface Listener {
        void head(int status, String retryAfter);
        /** The buffer is reused after the call returns. */
        void chunk(byte[] buffer, int length);
        void end();
        /** `headed`: the response head had already arrived. */
        void error(String code, boolean headed);
    }

    private final SSLSocketFactory factory;
    private final HostnameVerifier verifier;
    private final int port;

    HttpsExchange(SSLSocketFactory factory, HostnameVerifier verifier, int port) {
        this.factory = factory;
        this.verifier = verifier;
        this.port = port;
    }

    /** The request line and headers, or null when any part could inject a header or is not allowed. */
    static String requestHead(String host, String address, String path, String method, Map<String, String> headers, String body) {
        if (host == null || path == null || address == null || !address.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")
            || !host.matches("^[a-z0-9.-]{1,253}$") || !path.matches("^/[\\x21-\\x7e]*$") || !("GET".equals(method) || "POST".equals(method)))
            return null;
        StringBuilder head = new StringBuilder();
        head.append(method).append(' ').append(path).append(" HTTP/1.1\r\nHost: ").append(host).append("\r\nConnection: close\r\n");
        for (Map.Entry<String, String> header : headers.entrySet()) {
            String key = header.getKey(), value = header.getValue();
            if (!key.matches("^[A-Za-z0-9-]{1,64}$") || value == null || value.matches("(?s).*[\\r\\n].*") ||
                key.equalsIgnoreCase("Host") || key.equalsIgnoreCase("Connection") || key.equalsIgnoreCase("Content-Length") || key.equalsIgnoreCase("Transfer-Encoding"))
                return null;
            head.append(key).append(": ").append(value).append("\r\n");
        }
        if (body != null) head.append("Content-Length: ").append(body.getBytes(StandardCharsets.UTF_8).length).append("\r\n");
        return head.append("\r\n").toString();
    }

    /** Blocks until the exchange ends. Closing `plain` from another thread cancels it. */
    void run(Socket plain, String host, String address, String head, String body, BooleanSupplier cancelled, Listener listener) {
        SSLSocket socket = null;
        boolean headed = false;
        try {
            if (cancelled.getAsBoolean()) throw new InterruptedException();
            plain.connect(new InetSocketAddress(InetAddress.getByAddress(host, ipv4(address)), port), 20000);
            // TLS on the socket to the vetted address, with the original host name for SNI and verification.
            socket = (SSLSocket) factory.createSocket(plain, host, port, true);
            SSLParameters parameters = socket.getSSLParameters();
            parameters.setServerNames(Collections.singletonList(new SNIHostName(host)));
            parameters.setEndpointIdentificationAlgorithm("HTTPS");
            socket.setSSLParameters(parameters);
            socket.setSoTimeout(300000);
            socket.startHandshake();
            if (!verifier.verify(host, socket.getSession())) throw new SSLException("host");
            OutputStream out = socket.getOutputStream();
            out.write(head.getBytes(StandardCharsets.ISO_8859_1));
            if (body != null) out.write(body.getBytes(StandardCharsets.UTF_8));
            out.flush();
            InputStream in = new BufferedInputStream(socket.getInputStream(), 16384);
            int status;
            Map<String, String> fields;
            do {
                String[] parts = readLine(in).split(" ", 3);
                if (parts.length < 2 || !parts[0].startsWith("HTTP/1.")) throw new IOException("protocol");
                status = Integer.parseInt(parts[1]);
                fields = readHeaders(in);
            } while (status >= 100 && status < 200);
            headed = true;
            listener.head(status, fields.get("retry-after"));
            if (status >= 300 && status < 400 || status == 204 || status == 205) return;
            if ("chunked".equalsIgnoreCase(fields.getOrDefault("transfer-encoding", ""))) {
                while (true) {
                    long length = size(readLine(in).split(";", 2)[0], 16);
                    if (length == 0) { readHeaders(in); break; }
                    copy(in, length, listener);
                    if (!readLine(in).isEmpty()) throw new IOException("protocol");
                }
            } else if (fields.containsKey("content-length")) {
                copy(in, size(fields.get("content-length"), 10), listener);
            } else copy(in, -1, listener);
            listener.end();
        } catch (Exception e) {
            listener.error(cancelled.getAsBoolean() ? "interrupted" : classify(e), headed);
        } finally {
            try { if (socket != null) socket.close(); else plain.close(); } catch (Exception ignored) { }
        }
    }

    private static String classify(Exception e) {
        if (e instanceof SSLException) return "tls";
        if (e instanceof UnknownHostException) return "dns";
        return "network";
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

    /** A body or chunk size. A negative one would otherwise mean "read until the connection closes". */
    private static long size(String text, int radix) throws IOException {
        long value = Long.parseLong(text.trim(), radix);
        if (value < 0) throw new IOException("protocol");
        return value;
    }

    /** One CRLF-terminated line, at most 16 KiB. */
    private static String readLine(InputStream in) throws IOException {
        StringBuilder line = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') {
                int end = line.length();
                if (end > 0 && line.charAt(end - 1) == '\r') line.setLength(end - 1);
                return line.toString();
            }
            line.append((char) c);
            if (line.length() > 16384) throw new IOException("protocol");
        }
        throw new EOFException("protocol");
    }

    private static Map<String, String> readHeaders(InputStream in) throws IOException {
        Map<String, String> fields = new HashMap<>();
        for (int count = 0; ; count++) {
            String line = readLine(in);
            if (line.isEmpty()) return fields;
            if (count > 200) throw new IOException("protocol");
            int colon = line.indexOf(':');
            if (colon > 0) fields.put(line.substring(0, colon).trim().toLowerCase(Locale.ROOT), line.substring(colon + 1).trim());
        }
    }

    /** Passes on `length` bytes (or everything until the connection closes when negative) as they arrive. */
    private static void copy(InputStream in, long length, Listener listener) throws IOException {
        byte[] buffer = new byte[16384];
        long left = length;
        while (length < 0 || left > 0) {
            int want = length < 0 ? buffer.length : (int) Math.min(buffer.length, left);
            int read = in.read(buffer, 0, want);
            if (read == -1) {
                if (length < 0) return;
                throw new EOFException("protocol");
            }
            left -= read;
            listener.chunk(buffer, read);
        }
    }
}
