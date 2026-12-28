package dev.obsidiantavern.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Automatic copies of the library, in the app's own files (an empty folder name) or in one folder the owner
 * picked on the system screen. It reads, writes and removes only files named like such copies.
 */
class CopyFolder {
    private static final Pattern NAME = Pattern.compile(
        "obsidian-tavern-(auto|before-restore)-\\d{4}-\\d\\d-\\d\\d-\\d{6}-[a-f0-9]{8}\\.zip(\\.partial)?");
    private static final String PARTIAL = ".partial";
    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int LONGEST = 1024 * 1024;

    static final class Entry {
        final String name, id;
        final long bytes;
        Entry(String name, String id, long bytes) { this.name = name; this.id = id; this.bytes = bytes; }
    }

    private final Context context;
    private ParcelFileDescriptor open;
    private FileOutputStream out;
    private String folder, name;

    private final File place;

    /** `place` holds the copies kept inside the app. */
    CopyFolder(Context context, File place) { this.context = context; this.place = place; }

    static boolean copyName(String name) { return name != null && NAME.matcher(name).matches(); }

    private ContentResolver files() { return context.getContentResolver(); }
    private static boolean inside(String folder) { return folder.isEmpty(); }
    private File own() throws IOException {
        if (!place.isDirectory() && !place.mkdirs()) throw new IOException("folder");
        return place;
    }
    private static String checked(String name) throws IOException {
        if (!copyName(name)) throw new IOException("name");
        return name;
    }
    /** The picked folder, only while the owner's permission for it lasts. */
    private Uri tree(String folder) throws IOException {
        for (UriPermission held : files().getPersistedUriPermissions())
            if (held.getUri().toString().equals(folder) && held.isReadPermission() && held.isWritePermission()) return held.getUri();
        throw new IOException("folder");
    }
    private static Uri document(Uri tree, String id) { return DocumentsContract.buildDocumentUriUsingTree(tree, id); }

    void take(Uri uri) { files().takePersistableUriPermission(uri, ACCESS); }

    /** The picked folders the app still has access to. */
    List<String> held() {
        List<String> found = new ArrayList<>();
        for (UriPermission held : files().getPersistedUriPermissions()) if (held.isReadPermission()) found.add(held.getUri().toString());
        return found;
    }

    void keepOnly(String folder) {
        for (UriPermission held : files().getPersistedUriPermissions())
            if (!held.getUri().toString().equals(folder)) files().releasePersistableUriPermission(held.getUri(), ACCESS);
    }

    void check(String folder) throws Exception {
        if (inside(folder)) { own(); return; }
        Uri tree = tree(folder);
        Uri probe = DocumentsContract.createDocument(files(), document(tree, DocumentsContract.getTreeDocumentId(tree)),
            "application/octet-stream", "obsidian-tavern-" + Long.toHexString(System.nanoTime()) + PARTIAL);
        if (probe == null || !DocumentsContract.deleteDocument(files(), probe)) throw new IOException("folder");
    }

    List<Entry> list(String folder) throws Exception {
        List<Entry> found = new ArrayList<>();
        if (inside(folder)) {
            File[] all = own().listFiles();
            if (all == null) throw new IOException("folder");
            for (File file : all) if (file.isFile() && copyName(file.getName())) found.add(new Entry(file.getName(), null, file.length()));
            return found;
        }
        Uri tree = tree(folder);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor rows = files().query(children, new String[]{Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID, Document.COLUMN_SIZE}, null, null, null)) {
            if (rows == null) throw new IOException("folder");
            while (rows.moveToNext()) if (copyName(rows.getString(0))) found.add(new Entry(rows.getString(0), rows.getString(1), rows.getLong(2)));
        }
        return found;
    }

    private Uri find(String folder, String name) throws Exception {
        checked(name);
        for (Entry entry : list(folder)) if (entry.name.equals(name)) return document(tree(folder), entry.id);
        throw new IOException("missing");
    }

    void begin(String folder, String name) throws Exception {
        end("drop");
        checked(name);
        for (Entry entry : list(folder)) if (entry.name.equals(name)) throw new IOException("exists");
        String temporary = checked(name + PARTIAL);
        this.folder = folder;
        this.name = name;
        if (inside(folder)) out = new FileOutputStream(new File(own(), temporary));
        else {
            Uri tree = tree(folder);
            Uri file = DocumentsContract.createDocument(files(), document(tree, DocumentsContract.getTreeDocumentId(tree)), "application/octet-stream", temporary);
            open = file == null ? null : files().openFileDescriptor(file, "w");
            if (open == null) throw new IOException("folder");
            out = new FileOutputStream(open.getFileDescriptor());
        }
    }

    void write(byte[] data) throws IOException { out.write(data); }

    void end(String step) throws Exception {
        if (step.equals("written")) {
            out.getFD().sync();
            close();
            return;
        }
        if (name == null) return;
        String temporary = name + PARTIAL;
        if (step.equals("keep")) {
            if (inside(folder)) {
                if (!new File(own(), temporary).renameTo(new File(own(), name))) throw new IOException("name");
            } else {
                DocumentsContract.renameDocument(files(), find(folder, temporary), name);
                // A provider may pick another name; only the exact one counts as kept.
                find(folder, name);
            }
        } else {
            close();
            try { remove(folder, temporary); } catch (Exception ignored) { /* Never created, or cleaned up with a later copy. */ }
        }
        folder = name = null;
    }

    private void close() throws IOException {
        try { if (out != null) out.close(); if (open != null) open.close(); }
        finally { out = null; open = null; }
    }

    byte[] read(String folder, String name, long at, int length) throws Exception {
        if (at < 0 || length < 0 || length > LONGEST) throw new IOException("range");
        ByteBuffer data = ByteBuffer.allocate(length);
        if (inside(folder)) try (FileInputStream in = new FileInputStream(new File(own(), checked(name)))) { fill(in, data, at); }
        else try (ParcelFileDescriptor file = files().openFileDescriptor(find(folder, name), "r");
                  FileInputStream in = new FileInputStream(file.getFileDescriptor())) { fill(in, data, at); }
        byte[] read = new byte[data.position()];
        data.flip();
        data.get(read);
        return read;
    }
    private static void fill(FileInputStream in, ByteBuffer data, long at) throws IOException {
        while (data.hasRemaining()) if (in.getChannel().read(data, at + data.position()) < 0) return;
    }

    void remove(String folder, String name) throws Exception {
        if (inside(folder)) {
            File file = new File(own(), checked(name));
            if (file.exists() && !file.delete()) throw new IOException("remove");
        } else if (!DocumentsContract.deleteDocument(files(), find(folder, name))) throw new IOException("remove");
    }
}
