package dev.obsidiantavern.app;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** One short text in the app's own files. Android removes it only together with all data of the app. */
class LibraryNote {
    private static final int LONGEST = 1024;
    private final File file;

    LibraryNote(File file) { this.file = file; }

    /** Null only when there is no note. One that cannot be read still says that there was a library. */
    String read() {
        if (!file.exists()) return null;
        try { return file.length() > LONGEST ? "" : new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8); }
        catch (IOException e) { return ""; }
    }

    void write(String text) throws IOException {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > LONGEST) throw new IOException("note");
        File next = new File(file.getPath() + ".partial");
        try (FileOutputStream out = new FileOutputStream(next)) { out.write(bytes); out.getFD().sync(); }
        Files.move(next.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }
}
